"""Validation, malware scanning, and private storage for application files."""

from __future__ import annotations

import asyncio
import hashlib
import io
import re
import socket
import struct
from contextlib import suppress
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path, PurePosixPath
from typing import Any, Protocol, cast

import boto3  # type: ignore[import-untyped]
from botocore.config import Config  # type: ignore[import-untyped]
from PIL import Image, ImageOps, UnidentifiedImageError


class UploadKind(StrEnum):
    CV = "CV"
    CREDENTIAL = "CREDENCIAL"
    PHOTO = "FOTO"


MAX_FILE_BYTES = {
    UploadKind.CV: 10 * 1024 * 1024,
    UploadKind.CREDENTIAL: 10 * 1024 * 1024,
    UploadKind.PHOTO: 5 * 1024 * 1024,
}
MAX_IMAGE_PIXELS = 20_000_000
_ALLOWED_EXTENSIONS = {
    UploadKind.CV: {".pdf"},
    UploadKind.CREDENTIAL: {".pdf", ".jpg", ".jpeg", ".png"},
    UploadKind.PHOTO: {".jpg", ".jpeg", ".png"},
}
_SAFE_KEY = re.compile(r"^[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*$")


class UploadValidationError(ValueError):
    """The submitted filename or file bytes do not match the upload policy."""


class UploadTooLargeError(UploadValidationError):
    """The upload exceeds its per-kind size limit."""


class ScannerUnavailable(RuntimeError):
    """ClamAV did not return a trusted scan result."""


class StoredObjectTooLarge(ValueError):
    """A stored private object exceeds the caller's read limit."""


@dataclass(frozen=True, slots=True)
class SanitizedUpload:
    kind: UploadKind
    original_name: str
    content: bytes
    content_type: str
    sha256: str


def _validate_filename(kind: UploadKind, filename: str) -> str:
    if not filename or len(filename) > 255 or filename != filename.strip():
        raise UploadValidationError("Invalid filename")
    if any(char in filename for char in ("/", "\\", ":")) or any(
        ord(char) < 32 or ord(char) == 127 for char in filename
    ):
        raise UploadValidationError("Path components are not allowed")
    if PurePosixPath(filename).name != filename or filename in {".", ".."}:
        raise UploadValidationError("Invalid filename")
    if Path(filename).suffix.lower() not in _ALLOWED_EXTENSIONS[kind]:
        raise UploadValidationError("Unsupported file extension")
    return filename


def _normalize_image(content: bytes, filename: str) -> tuple[bytes, str]:
    extension = Path(filename).suffix.lower()
    expected_format = "PNG" if extension == ".png" else "JPEG"
    try:
        with Image.open(io.BytesIO(content)) as source:
            if source.format != expected_format:
                raise UploadValidationError("Image signature does not match its extension")
            if (
                source.width <= 0
                or source.height <= 0
                or source.width * source.height > MAX_IMAGE_PIXELS
            ):
                raise UploadValidationError("Image dimensions are not allowed")
            source.load()
            normalized = ImageOps.exif_transpose(source)
            if expected_format == "JPEG":
                normalized = normalized.convert("RGB")
            elif normalized.mode not in {"RGB", "RGBA"}:
                normalized = normalized.convert("RGBA" if "A" in normalized.getbands() else "RGB")
            output = io.BytesIO()
            if expected_format == "JPEG":
                normalized.save(output, format="JPEG", quality=90, optimize=True)
            else:
                normalized.save(output, format="PNG", optimize=True)
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise UploadValidationError("Image dimensions are not allowed") from exc
    except (OSError, UnidentifiedImageError) as exc:
        raise UploadValidationError("Invalid image data") from exc
    return output.getvalue(), "image/png" if expected_format == "PNG" else "image/jpeg"


def validate_upload(kind: UploadKind, filename: str, content: bytes) -> SanitizedUpload:
    safe_name = _validate_filename(kind, filename)
    if not content:
        raise UploadValidationError("Empty files are not allowed")
    if len(content) > MAX_FILE_BYTES[kind]:
        raise UploadTooLargeError("File is too large")

    extension = Path(safe_name).suffix.lower()
    if extension == ".pdf":
        if not content.startswith(b"%PDF-") or b"%%EOF" not in content[-4096:]:
            raise UploadValidationError("Invalid PDF signature")
        content_type = "application/pdf"
    else:
        content, content_type = _normalize_image(content, safe_name)
        if len(content) > MAX_FILE_BYTES[kind]:
            raise UploadTooLargeError("Normalized image is too large")

    return SanitizedUpload(
        kind=kind,
        original_name=safe_name,
        content=content,
        content_type=content_type,
        sha256=hashlib.sha256(content).hexdigest(),
    )


class PrivateObjectStorage(Protocol):
    async def put(self, key: str, content: bytes, content_type: str, sha256: str) -> None: ...

    async def get(self, key: str, *, max_bytes: int) -> bytes: ...

    async def delete(self, key: str) -> None: ...


class LocalPrivateObjectStorage:
    """Filesystem adapter rooted outside the static web directory."""

    def __init__(self, root: Path) -> None:
        self._root = root.resolve()

    def _destination(self, key: str) -> Path:
        if not _SAFE_KEY.fullmatch(key):
            raise ValueError("Invalid private object key")
        destination = (self._root / Path(*PurePosixPath(key).parts)).resolve()
        try:
            destination.relative_to(self._root)
        except ValueError as exc:
            raise ValueError("Object key escapes private storage") from exc
        return destination

    async def put(self, key: str, content: bytes, content_type: str, sha256: str) -> None:
        del content_type, sha256
        await asyncio.to_thread(self._put_sync, key, content)

    async def get(self, key: str, *, max_bytes: int) -> bytes:
        return await asyncio.to_thread(self._get_sync, key, max_bytes)

    def _get_sync(self, key: str, max_bytes: int) -> bytes:
        if max_bytes <= 0:
            raise ValueError("max_bytes must be positive")
        with self._destination(key).open("rb") as source:
            content = source.read(max_bytes + 1)
        if len(content) > max_bytes:
            raise StoredObjectTooLarge("Private object exceeds the configured size limit")
        return content

    def _put_sync(self, key: str, content: bytes) -> None:
        destination = self._destination(key)
        destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with suppress(OSError):
            destination.parent.chmod(0o700)
        with destination.open("xb") as output:
            output.write(content)
            output.flush()

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self._delete_sync, key)

    def _delete_sync(self, key: str) -> None:
        try:
            self._destination(key).unlink(missing_ok=True)
        except OSError:
            raise


class S3PrivateObjectStorage:
    """S3-compatible server-side upload; never grants object ACLs."""

    def __init__(self, *, client: Any, bucket: str) -> None:
        self._client = client
        self._bucket = bucket

    @classmethod
    def configured(
        cls, *, bucket: str, region: str, endpoint_url: str | None = None
    ) -> S3PrivateObjectStorage:
        client = boto3.client(
            "s3",
            region_name=region,
            endpoint_url=endpoint_url,
            config=Config(
                connect_timeout=5,
                read_timeout=30,
                retries={"max_attempts": 2},
                s3={"addressing_style": "path"} if endpoint_url else {},
            ),
        )
        return cls(client=client, bucket=bucket)

    async def put(self, key: str, content: bytes, content_type: str, sha256: str) -> None:
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=self._bucket,
            Key=key,
            Body=content,
            ContentType=content_type,
            Metadata={"sha256": sha256},
            ServerSideEncryption="AES256",
        )

    async def get(self, key: str, *, max_bytes: int) -> bytes:
        return await asyncio.to_thread(self._get_sync, key, max_bytes)

    def _get_sync(self, key: str, max_bytes: int) -> bytes:
        if not _SAFE_KEY.fullmatch(key):
            raise ValueError("Invalid private object key")
        if max_bytes <= 0:
            raise ValueError("max_bytes must be positive")
        response = self._client.get_object(Bucket=self._bucket, Key=key)
        body = response["Body"]
        try:
            content = cast(bytes, body.read(max_bytes + 1))
        finally:
            body.close()
        if len(content) > max_bytes:
            raise StoredObjectTooLarge("Private object exceeds the configured size limit")
        return content

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self._client.delete_object, Bucket=self._bucket, Key=key)


class ClamAVScanner:
    """Scan bytes using clamd's length-prefixed INSTREAM protocol."""

    def __init__(self, host: str | None, port: int = 3310, timeout_seconds: float = 5.0) -> None:
        self._host = host
        self._port = port
        self._timeout = timeout_seconds

    async def scan(self, content: bytes) -> bool:
        if not self._host:
            raise ScannerUnavailable("ClamAV host is not configured")
        try:
            return await asyncio.to_thread(self._scan_sync, content)
        except (OSError, TimeoutError) as exc:
            raise ScannerUnavailable("ClamAV did not return a scan result") from exc

    def _scan_sync(self, content: bytes) -> bool:
        if self._host is None:
            raise ScannerUnavailable("ClamAV host is not configured")
        with socket.create_connection(
            (self._host, self._port), timeout=self._timeout
        ) as connection:
            connection.settimeout(self._timeout)
            connection.sendall(b"zINSTREAM\0")
            for offset in range(0, len(content), 64 * 1024):
                chunk = content[offset : offset + 64 * 1024]
                connection.sendall(struct.pack(">I", len(chunk)))
                connection.sendall(chunk)
            connection.sendall(struct.pack(">I", 0))
            response = bytearray()
            while len(response) < 4096:
                chunk = connection.recv(512)
                if not chunk:
                    break
                response.extend(chunk)
                if b"\0" in response or b"\n" in response:
                    break

        result = bytes(response).decode("utf-8", errors="replace").strip("\0\r\n ")
        if result.endswith("OK"):
            return False
        if "FOUND" in result:
            return True
        raise ScannerUnavailable("ClamAV returned an invalid scan response")


def build_object_storage(settings: Any) -> PrivateObjectStorage:
    if settings.upload_storage_backend == "local":
        return LocalPrivateObjectStorage(settings.upload_storage_dir)
    if settings.upload_s3_bucket is None:
        raise RuntimeError("SAFE_UPLOAD_S3_BUCKET is required for S3 storage")
    return S3PrivateObjectStorage.configured(
        bucket=settings.upload_s3_bucket,
        region=settings.upload_s3_region,
        endpoint_url=settings.upload_s3_endpoint_url,
    )
