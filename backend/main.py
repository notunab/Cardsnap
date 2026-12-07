
from fastapi import FastAPI, File, UploadFile, HTTPException
from google.cloud import vision

app = FastAPI(title="CardSnap API")


@app.get("/")
def home():
    return {
        "message": "Welcome to CardSnap Backend!",
        "status": "Running successfully"
    }


@app.post("/api/ocr")
def extract_text(file: UploadFile = File(...)):
    # Check that the uploaded file is an image
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a valid image."
        )

    # Read the uploaded image
    image_bytes = file.file.read()

    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image is empty."
        )

    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Image size must be less than 10 MB."
        )

    try:
        # Connect to Google Cloud Vision
        client = vision.ImageAnnotatorClient()

        image = vision.Image(content=image_bytes)

        # Extract text from the visiting card
        response = client.document_text_detection(image=image)

        if response.error.message:
            raise HTTPException(
                status_code=502,
                detail=response.error.message
            )

        extracted_text = ""

        if response.full_text_annotation:
            extracted_text = response.full_text_annotation.text

        # Collect detected language codes
        detected_languages = set()

        if response.full_text_annotation:
            for page in response.full_text_annotation.pages:
                for block in page.blocks:
                    for language in block.property.detected_languages:
                        detected_languages.add(language.language_code)

        return {
            "filename": file.filename,
            "extracted_text": extracted_text,
            "detected_languages": sorted(detected_languages),
            "status": "OCR completed successfully"
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"OCR processing failed: {str(error)}"
        )
