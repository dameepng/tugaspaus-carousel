from sqlalchemy import Column, Integer, String
from database import Base

class CarouselSlide(Base):
    __tablename__ = "carousel_slides"

    id = Column(Integer, primary_key=True, index=True)
    slide_number = Column(Integer, nullable=False)
    background_color = Column(String, nullable=False)  # Stores options "blue" or "white"
    meta_category = Column(String, nullable=False)
    main_title = Column(String, nullable=False)
    sub_text = Column(String, nullable=False)
