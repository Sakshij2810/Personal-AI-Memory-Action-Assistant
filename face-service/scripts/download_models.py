from hashlib import sha256
from pathlib import Path
import os
import shutil
import tempfile
from urllib.request import Request, urlopen


BASE_DIR = Path(__file__).resolve().parents[1]
MODEL_DIR = BASE_DIR / "models"

MODELS = {
    "face_detection_yunet_2023mar.onnx": {
        "url": (
            "https://huggingface.co/opencv/opencv_zoo/resolve/main/"
            "models/face_detection_yunet/"
            "face_detection_yunet_2023mar.onnx"
        ),
        "sha256": (
            "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
        ),
    },
    "face_recognition_sface_2021dec.onnx": {
        "url": (
            "https://huggingface.co/opencv/opencv_zoo/resolve/main/"
            "models/face_recognition_sface/"
            "face_recognition_sface_2021dec.onnx"
        ),
        "sha256": (
            "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79"
        ),
    },
}


def calculate_sha256(file_path: Path) -> str:
    digest = sha256()

    with file_path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def download_model(filename: str, metadata: dict) -> None:
    destination = MODEL_DIR / filename
    expected_hash = metadata["sha256"]

    if destination.is_file():
        actual_hash = calculate_sha256(destination)

        if actual_hash == expected_hash:
            print(f"Verified existing model: {filename}")
            return

        print(f"Existing model checksum mismatch; replacing: {filename}")

    request = Request(
        metadata["url"],
        headers={"User-Agent": "MemoSphereAI-Model-Setup/1.0"},
    )

    temporary_path = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=MODEL_DIR,
            prefix=f".{filename}.",
            suffix=".tmp",
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)

            with urlopen(request, timeout=120) as response:
                shutil.copyfileobj(response, temporary_file)

        actual_hash = calculate_sha256(temporary_path)

        if actual_hash != expected_hash:
            raise RuntimeError(
                f"SHA-256 mismatch for {filename}: "
                f"expected {expected_hash}, got {actual_hash}"
            )

        os.replace(temporary_path, destination)
        temporary_path = None

        print(f"Downloaded and verified: {filename}")

    finally:
        if temporary_path and temporary_path.exists():
            temporary_path.unlink()


def main() -> None:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    for filename, metadata in MODELS.items():
        download_model(filename, metadata)

    print("All face recognition models are ready.")


if __name__ == "__main__":
    main()
