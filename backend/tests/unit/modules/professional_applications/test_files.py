"""Upload validation, normalization, private storage and scanner protocol."""

import asyncio
import io
import socketserver
import struct
import threading
from pathlib import Path
from typing import Any
from unittest.mock import Mock

import pytest
from PIL import Image

from app.modules.professional_applications.files import (
    MAX_FILE_BYTES,
    ClamAVScanner,
    LocalPrivateObjectStorage,
    S3PrivateObjectStorage,
    ScannerUnavailable,
    UploadKind,
    UploadTooLargeError,
    UploadValidationError,
    validate_upload,
)

_PDF = b"%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"


def _jpeg_with_exif() -> bytes:
    output = io.BytesIO()
    image = Image.new("RGB", (3, 2), color=(10, 20, 30))
    exif = Image.Exif()
    exif[0x010E] = "private gps-like description"
    image.save(output, format="JPEG", exif=exif)
    return output.getvalue()


def test_upload_validation_checks_name_extension_signature_and_size() -> None:
    valid = validate_upload(UploadKind.CV, "cv.pdf", _PDF)
    assert valid.content_type == "application/pdf"
    assert valid.content == _PDF
    assert len(valid.sha256) == 64

    with pytest.raises(UploadValidationError):
        validate_upload(UploadKind.CV, "cv.pdf", b"not a PDF")
    with pytest.raises(UploadValidationError):
        validate_upload(UploadKind.CV, "../cv.pdf", _PDF)
    with pytest.raises(UploadValidationError):
        validate_upload(UploadKind.CV, "cv.exe", _PDF)
    with pytest.raises(UploadValidationError):
        validate_upload(UploadKind.CV, "large.pdf", _PDF + b"x" * (10 * 1024 * 1024))


def test_profile_image_is_decoded_reencoded_and_loses_metadata() -> None:
    normalized = validate_upload(UploadKind.PHOTO, "profile.jpg", _jpeg_with_exif())
    assert normalized.content_type == "image/jpeg"
    with Image.open(io.BytesIO(normalized.content)) as image:
        assert image.format == "JPEG"
        assert image.size == (3, 2)
        assert image.getexif() == {}


def test_profile_image_polyglot_is_reencoded_without_trailing_active_content() -> None:
    marker = b"<html><script>window.polyglot = true</script></html>"
    output = io.BytesIO()
    Image.new("RGB", (3, 2), color=(10, 20, 30)).save(output, format="PNG")

    normalized = validate_upload(UploadKind.PHOTO, "profile.png", output.getvalue() + marker)

    assert marker not in normalized.content
    assert normalized.content_type == "image/png"
    with Image.open(io.BytesIO(normalized.content)) as image:
        assert image.format == "PNG"
        assert image.size == (3, 2)


@pytest.mark.parametrize("kind", list(UploadKind))
def test_each_upload_kind_enforces_its_configured_size_limit(kind: UploadKind) -> None:
    if kind is UploadKind.CV:
        filename = "cv.pdf"
    elif kind is UploadKind.CREDENTIAL:
        filename = "credential.pdf"
    else:
        filename = "profile.png"
    with pytest.raises(UploadTooLargeError):
        validate_upload(kind, filename, b"x" * (MAX_FILE_BYTES[kind] + 1))


def test_storage_keys_cannot_escape_private_root_and_s3_never_sets_public_acl(
    tmp_path: Path,
) -> None:
    local = LocalPrivateObjectStorage(tmp_path / "private")
    with pytest.raises(ValueError):
        asyncio.run(local.put("../../outside", b"safe", "application/pdf", "a" * 64))

    client: Any = Mock()
    s3 = S3PrivateObjectStorage(client=client, bucket="safe-private")
    asyncio.run(s3.put("applications/uuid/file", b"safe", "application/pdf", "a" * 64))
    client.put_object.assert_called_once()
    request = client.put_object.call_args.kwargs
    assert request["ServerSideEncryption"] == "AES256"
    assert "ACL" not in request
    assert request["Metadata"] == {"sha256": "a" * 64}


def test_private_storage_reads_a_requested_object_with_a_strict_byte_limit(tmp_path: Path) -> None:
    local = LocalPrivateObjectStorage(tmp_path / "private")
    asyncio.run(local.put("applications/app/file", _PDF, "application/pdf", "a" * 64))
    assert asyncio.run(local.get("applications/app/file", max_bytes=len(_PDF))) == _PDF
    with pytest.raises(ValueError, match="size"):
        asyncio.run(local.get("applications/app/file", max_bytes=len(_PDF) - 1))

    body = io.BytesIO(_PDF)
    client: Any = Mock()
    client.get_object.return_value = {"Body": body}
    s3 = S3PrivateObjectStorage(client=client, bucket="safe-private")
    assert asyncio.run(s3.get("applications/app/file", max_bytes=len(_PDF))) == _PDF
    client.get_object.assert_called_once_with(Bucket="safe-private", Key="applications/app/file")
    assert body.closed

    oversized_body = io.BytesIO(_PDF)
    oversized_client: Any = Mock()
    oversized_client.get_object.return_value = {"Body": oversized_body}
    oversized_s3 = S3PrivateObjectStorage(client=oversized_client, bucket="safe-private")
    with pytest.raises(ValueError, match="size"):
        asyncio.run(oversized_s3.get("applications/app/file", max_bytes=len(_PDF) - 1))
    assert oversized_body.closed


def _read_exact(connection: Any, count: int) -> bytes:
    data = bytearray()
    while len(data) < count:
        piece = connection.recv(count - len(data))
        if not piece:
            break
        data.extend(piece)
    return bytes(data)


class _ScannerHandler(socketserver.BaseRequestHandler):
    def handle(self) -> None:
        assert _read_exact(self.request, len(b"zINSTREAM\0")) == b"zINSTREAM\0"
        self.server.scanned = bytearray()  # type: ignore[attr-defined]
        while True:
            chunk_size = struct.unpack(">I", _read_exact(self.request, 4))[0]
            if chunk_size == 0:
                break
            self.server.scanned.extend(_read_exact(self.request, chunk_size))  # type: ignore[attr-defined]
        self.request.sendall(self.server.response)  # type: ignore[attr-defined]


class _ClamServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True

    def __init__(self, response: bytes) -> None:
        super().__init__(("127.0.0.1", 0), _ScannerHandler)
        self.response = response
        self.scanned = bytearray()


def test_clamd_instream_scans_content_and_fails_closed_on_infection() -> None:
    for response, expected in ((b"stream: OK\0", False), (b"stream: Eicar FOUND\0", True)):
        server = _ClamServer(response)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        scanner = ClamAVScanner("127.0.0.1", server.server_address[1], timeout_seconds=1)
        try:
            assert asyncio.run(scanner.scan(b"sample bytes")) is expected
            assert server.scanned == b"sample bytes"
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=1)

    with pytest.raises(ScannerUnavailable):
        asyncio.run(ClamAVScanner(None).scan(b"sample bytes"))
