
from fastapi import FastAPI

app = FastAPI(title="AI Studio API")


@app.get("/")
def root():
    return {
        "application": "AI Studio",
        "status": "running"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}
