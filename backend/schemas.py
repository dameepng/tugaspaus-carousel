from pydantic import BaseModel, Field
from typing import Literal

class SlideBase(BaseModel):
    slide_number: int = Field(..., description="The sequence order of the slide")
    background_color: Literal["blue", "white"] = Field(..., description="Background color option, must be 'blue' or 'white'")
    meta_category: str = Field(..., description="Category tag of the slide content")
    main_title: str = Field(..., description="Main title of the slide")
    sub_text: str = Field("", description="Subtext or description of the slide (empty for cover slides)")

class SlideCreate(SlideBase):
    pass

class SlideResponse(SlideBase):
    id: int

    class Config:
        # Support Pydantic v1 (orm_mode) and Pydantic v2 (from_attributes)
        orm_mode = True
        from_attributes = True

class SlideGenerateRequest(BaseModel):
    topic: str = Field(..., description="The main topic or theme for the carousel slides")
    num_slides: int = Field(4, ge=1, le=10, description="Number of slides to generate (1 to 10)")

