from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# SQLite database URL. This will create database.db inside the backend directory if executed from the backend folder.
SQLALCHEMY_DATABASE_URL = "sqlite:///./database.db"

# connect_args={"check_same_thread": False} is required only for SQLite.
# It allows multiple threads to interact with the database session.
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

# Dependency utility to obtain the database session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
