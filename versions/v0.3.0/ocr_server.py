"""Optional local PaddleOCR adapter. Start with: python ocr_server.py"""
import os
import tempfile
from pathlib import Path
from threading import Lock

from flask import Flask, jsonify, request
from paddleocr import PaddleOCR

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024
allowed_origin = os.getenv("LEDGER_ORIGIN", "http://localhost:8000")
ocr_lock = Lock()
ocr = None


@app.after_request
def allow_frontend(response):
    origin = request.headers.get("Origin")
    if origin == allowed_origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    return response


@app.post("/recognize")
def recognize():
    global ocr
    if request.headers.get("Origin") not in (None, allowed_origin):
        return jsonify(error="Origin not allowed"), 403
    upload = request.files.get("image")
    if upload is None or request.form.get("model") != "PP-OCRv5":
        return jsonify(error="Expected image and model PP-OCRv5"), 400
    with tempfile.TemporaryDirectory() as directory:
        image = Path(directory) / "bill-image"
        upload.save(image)
        from PIL import Image, UnidentifiedImageError
        try:
            with Image.open(image) as source:
                if source.width * source.height > 20_000_000:
                    return jsonify(error="Image has too many pixels"), 413
                png = image.with_suffix(".png")
                source.convert("RGB").save(png)
        except (OSError, UnidentifiedImageError, Image.DecompressionBombError):
            return jsonify(error="Unsupported image"), 400
        with ocr_lock:
            if ocr is None:
                ocr = PaddleOCR(
                    lang="ch",
                    ocr_version="PP-OCRv5",
                    text_detection_model_name="PP-OCRv5_mobile_det",
                    text_recognition_model_name="PP-OCRv5_mobile_rec",
                    use_doc_orientation_classify=False,
                    use_doc_unwarping=False,
                    use_textline_orientation=False,
                    device="cpu",
                )
            pages = ocr.predict(str(png))
            return jsonify(text="\n".join(line for page in pages for line in page["rec_texts"]))


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8787)
