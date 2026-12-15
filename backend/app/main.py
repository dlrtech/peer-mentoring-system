import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.routers import auth, mentors, courses, search, availability_slots, appointments, notifications, blocks, complaints, admin, messages, reviews
from app.security.errors import validation_exception_handler

load_dotenv()

app = FastAPI(
    title="Peer Mentoring System",
    description="Akran Mentörlük Sistemi API",
    version="0.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        os.getenv("FRONTEND_URL", "http://localhost:5173")
    ],
    allow_credentials=False,
    allow_methods=[
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS"
    ],
    allow_headers=[
        "Accept",
        "Content-Type",
        "Authorization"
    ],
    expose_headers=["Retry-After"],
)


app.add_exception_handler(RequestValidationError, validation_exception_handler)

app.include_router(auth.router)
app.include_router(mentors.router)
app.include_router(courses.router)
app.include_router(search.router)
app.include_router(availability_slots.router)
app.include_router(appointments.slots_router)
app.include_router(appointments.router)
app.include_router(notifications.router)
app.include_router(blocks.router)
app.include_router(complaints.router)
app.include_router(admin.router)
app.include_router(messages.router)
app.include_router(reviews.appointments_router)
app.include_router(reviews.mentors_router)


@app.get("/")
def home():
    return {"message": "Peer Mentoring System API is running"}


@app.get("/health")
def health_check():
    return {"status": "ok"}
