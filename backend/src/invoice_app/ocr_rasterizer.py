"""Bound OCRmyPDF's page render before PDFium allocates the bitmap."""

from math import sqrt
from pathlib import Path

import pikepdf
from ocrmypdf import OcrOptions, hookimpl
from ocrmypdf.builtin_plugins import pypdfium
from ocrmypdf.helpers import Resolution

MAX_RASTER_DPI = 400
MAX_RASTER_PIXELS = 16_000_000
MAX_RASTER_SIDE = 6_000


@hookimpl(tryfirst=True)
def rasterize_pdf_page(
    input_file: Path,
    output_file: Path,
    raster_device: str,
    raster_dpi: Resolution,
    pageno: int,
    page_dpi: Resolution | None,
    rotation: int | None,
    filter_vector: bool,
    stop_on_soft_error: bool,
    options: OcrOptions | None,
    use_cropbox: bool,
) -> Path | None:
    with pikepdf.open(input_file) as pdf:
        page = pdf.pages[pageno - 1]
        left, bottom, right, top = page.cropbox if use_cropbox else page.mediabox

    # PDFium renders at a uniform scale. One dense embedded image can raise
    # that scale for the entire page, even when most of the page is native text.
    maximum_dpi = max(float(raster_dpi.x), float(raster_dpi.y), 1.0)
    width = max(abs(float(right) - float(left)) * maximum_dpi / 72, 1.0)
    height = max(abs(float(top) - float(bottom)) * maximum_dpi / 72, 1.0)
    scale = min(
        1.0,
        MAX_RASTER_DPI / maximum_dpi,
        sqrt(MAX_RASTER_PIXELS / (width * height)),
        MAX_RASTER_SIDE / max(width, height),
    )
    if scale == 1:
        return None  # Let the default renderer handle normal-resolution pages.

    return pypdfium.rasterize_pdf_page(
        input_file=input_file,
        output_file=output_file,
        raster_device=raster_device,
        raster_dpi=Resolution(raster_dpi.x * scale, raster_dpi.y * scale),
        pageno=pageno,
        page_dpi=Resolution(page_dpi.x * scale, page_dpi.y * scale)
        if page_dpi
        else None,
        rotation=rotation,
        filter_vector=filter_vector,
        stop_on_soft_error=stop_on_soft_error,
        options=options,
        use_cropbox=use_cropbox,
    )
