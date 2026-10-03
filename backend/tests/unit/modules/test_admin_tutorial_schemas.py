"""Public HTTPS media URL policy for administrator-managed tutorials."""

import pytest

from app.modules.admin.tutorial_schemas import validate_public_https_url


@pytest.mark.parametrize(
    "url",
    [
        "http://cdn.example.com/video.mp4",
        "blob:https://cdn.example.com/video",
        "data:video/mp4;base64,AAAA",
        "https://user:secret@cdn.example.com/video.mp4",
        "https://localhost/video.mp4",
        "https://media.local/video.mp4",
        "https://127.0.0.1/video.mp4",
        "https://10.2.3.4/video.mp4",
        "https://127.1/video.mp4",
        "https://0x7f.0.0.1/video.mp4",
        "https://%31%32%37.0.0.1/video.mp4",
        "https://１２７.０.０.１/video.mp4",
        "https://１２７。０。０。１/video.mp4",
        "https://media%2einternal/video.mp4",
        "https://[::1]/video.mp4",
        "https://[fe80::1]/video.mp4",
    ],
)
def test_tutorial_media_rejects_non_https_local_and_private_urls(url: str) -> None:
    with pytest.raises(ValueError):
        validate_public_https_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://cdn.example.com/tutorial.mp4",
        "https://media.example.test/tutorial.mp4?token=read-only",
        "https://1.1.1.1/video.mp4",
    ],
)
def test_tutorial_media_accepts_https_public_video_urls(url: str) -> None:
    assert validate_public_https_url(url) == url
