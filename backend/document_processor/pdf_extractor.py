from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import pymupdf


MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024
MAX_PDF_PAGES = 100
MIN_EXTRACTED_CHARACTERS = 30
RENDER_SCALE = 2.0


class PDFExtractionError(Exception):
    """Raised when a PDF cannot be safely processed."""


def extract_pdf(
    pdf_path: str | Path,
    render_directory: str | Path,
) -> dict[str, Any]:
    source_path = Path(pdf_path).resolve()
    output_directory = Path(render_directory).resolve()

    if not source_path.is_file():
        raise PDFExtractionError("PDF file does not exist.")

    file_size = source_path.stat().st_size

    if file_size <= 0:
        raise PDFExtractionError("PDF file is empty.")

    if file_size > MAX_FILE_SIZE_BYTES:
        raise PDFExtractionError("PDF exceeds the 20 MB file-size limit.")

    output_directory.mkdir(parents=True, exist_ok=True)

    try:
        document = pymupdf.open(source_path)
    except Exception as exc:
        raise PDFExtractionError(
            "File is not a valid or readable PDF."
        ) from exc

    try:
        if not document.is_pdf:
            raise PDFExtractionError("Input file is not a PDF.")

        page_count = len(document)

        if page_count == 0:
            raise PDFExtractionError("PDF contains no pages.")

        if page_count > MAX_PDF_PAGES:
            raise PDFExtractionError(
                f"PDF exceeds the {MAX_PDF_PAGES}-page limit."
            )

        pages: list[dict[str, Any]] = []

        for page_index in range(page_count):
            page = document.load_page(page_index)
            page_number = page_index + 1

            extracted_text = page.get_text("text").strip()
            meaningful_text = " ".join(extracted_text.split())

            requires_ocr = (
                len(meaningful_text) < MIN_EXTRACTED_CHARACTERS
            )

            page_result: dict[str, Any] = {
                "page_number": page_number,
                "text": extracted_text,
                "character_count": len(meaningful_text),
                "requires_ocr": requires_ocr,
                "rendered_image_path": None,
                "image_width": None,
                "image_height": None,
            }

            if requires_ocr:
                pixmap = page.get_pixmap(
                    matrix=pymupdf.Matrix(RENDER_SCALE, RENDER_SCALE),
                    colorspace=pymupdf.csRGB,
                    alpha=False,
                )

                image_path = (
                    output_directory / f"page-{page_number:04d}.png"
                )
                pixmap.save(image_path)

                page_result.update(
                    {
                        "rendered_image_path": str(image_path),
                        "image_width": pixmap.width,
                        "image_height": pixmap.height,
                    }
                )

            pages.append(page_result)

        return {
            "success": True,
            "source_filename": source_path.name,
            "page_count": page_count,
            "pages_requiring_ocr": sum(
                1 for page in pages if page["requires_ocr"]
            ),
            "pages": pages,
        }

    finally:
        document.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract text and render OCR pages from a PDF."
    )
    parser.add_argument("--input", required=True, help="Input PDF path")
    parser.add_argument(
        "--output-dir",
        required=True,
        help="Directory for rendered OCR page images",
    )

    args = parser.parse_args()

    try:
        result = extract_pdf(args.input, args.output_dir)
        print(json.dumps(result, ensure_ascii=False))
    except PDFExtractionError as exc:
        print(
            json.dumps({"success": False, "error": str(exc)}),
            file=sys.stderr,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
