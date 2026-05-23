import html2canvas from "html2canvas";
import JSZip from "jszip";

// Base Backend FastAPI URL
const API_BASE_URL = "http://127.0.0.1:8000/api";

// Global slide cache for easy modal population
let loadedSlides = [];

/**
 * Fetches all slide records from the database via FastAPI GET endpoint
 */
async function fetchSlides() {
    try {
        const response = await fetch(`${API_BASE_URL}/slides`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const slides = await response.json();
        return slides;
    } catch (error) {
        console.error("Error fetching slides:", error);
        return [];
    }
}

/**
 * Renders slide cards inside the Live Preview Workspace container conforming to Tasks branding
 * @param {Array} slides - Array of slide objects to render
 */
function renderSlides(slides) {
    loadedSlides = slides || [];
    const container = document.getElementById("slides-container");
    const countEl = document.getElementById("slide-count");
    const downloadAllBtn = document.getElementById("download-all-btn");
    
    if (!container) return;

    // Toggle visibility of the "Download All" button
    if (downloadAllBtn) {
        if (slides && slides.length > 0) {
            downloadAllBtn.style.display = "flex";
        } else {
            downloadAllBtn.style.display = "none";
        }
    }

    if (!slides || slides.length === 0) {
        container.innerHTML = `<div class="empty-state"><p>Belum ada slide. Generate dengan AI atau tambahkan secara manual.</p></div>`;
        if (countEl) countEl.textContent = "0 slides";
        return;
    }

    if (countEl) countEl.textContent = `${slides.length} slide${slides.length > 1 ? 's' : ''}`;

    // Clear loading placeholder or existing elements
    container.innerHTML = "";

    slides.forEach(slide => {
        const card = document.createElement("div");
        // Apply class styling based on database background_color ("blue" or "white")
        const bgClass = slide.background_color === "blue" ? "bg-blue" : "bg-white";
        const isCover = slide.slide_number === 1;
        card.className = `slide-card ${bgClass}${isCover ? ' slide-cover' : ''}`;

        // sub_text: hide on cover slide (slide_number === 1)
        const subTextHTML = (slide.sub_text && !isCover)
            ? `<p class="slide-sub-text">${escapeHTML(slide.sub_text)}</p>`
            : '';

        // Build premium typography slide layout
        card.innerHTML = `
            <div class="slide-actions" data-html2canvas-ignore="true">
                <button class="edit-btn" data-id="${slide.id}">Edit</button>
                <button class="download-btn" data-id="${slide.id}">PNG</button>
                <button class="delete-btn" data-id="${slide.id}">Delete</button>
            </div>
            <div class="slide-top">
                <div class="slide-meta">${escapeHTML(slide.meta_category)}</div>
            </div>
            <div class="slide-title-container">
                <h2 class="slide-main-title">${escapeHTML(slide.main_title)}</h2>
                ${subTextHTML}
            </div>
            <div class="slide-footer">
                <span class="swipe-left">Swipe Left</span>
                <span class="brand-tag">@tugaspaus</span>
            </div>
        `;

        container.appendChild(card);
    });

    // Attach deletion event listeners to all newly created delete buttons
    const deleteButtons = container.querySelectorAll(".delete-btn");
    deleteButtons.forEach(btn => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            const id = e.target.getAttribute("data-id");
            if (id) {
                await deleteSlide(id);
            }
        });
    });

    // Attach edit event listeners to all edit buttons
    const editButtons = container.querySelectorAll(".edit-btn");
    editButtons.forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const id = e.target.getAttribute("data-id");
            if (id) {
                openEditModal(id);
            }
        });
    });

    // Attach download event listeners to all download buttons
    const downloadButtons = container.querySelectorAll(".download-btn");
    downloadButtons.forEach(btn => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            const id = e.target.getAttribute("data-id");
            const cardElement = btn.closest(".slide-card");
            if (id && cardElement) {
                const slideObj = loadedSlides.find(s => String(s.id) === String(id));
                const slideNum = slideObj ? slideObj.slide_number : id;
                await downloadSlide(cardElement, slideNum);
            }
        });
    });
}

/**
 * Opens the Edit Slide Modal and populates inputs with current slide data
 * @param {string|number} slideId - Slide ID to edit
 */
function openEditModal(slideId) {
    const slide = loadedSlides.find(s => String(s.id) === String(slideId));
    if (!slide) return;

    document.getElementById("edit_id").value = slide.id;
    document.getElementById("edit_slide_number").value = slide.slide_number;
    document.getElementById("edit_background_color").value = slide.background_color;
    document.getElementById("edit_meta_category").value = slide.meta_category;
    document.getElementById("edit_main_title").value = slide.main_title;
    document.getElementById("edit_sub_text").value = slide.sub_text || "";

    const modal = document.getElementById("edit-modal");
    if (modal) {
        modal.style.display = "flex";
    }
}

/**
 * Closes the Edit Slide Modal
 */
function closeEditModal() {
    const modal = document.getElementById("edit-modal");
    if (modal) {
        modal.style.display = "none";
    }
    const form = document.getElementById("edit-form");
    if (form) {
        form.reset();
    }
}

/**
 * Submits the edited slide data via PUT request to FastAPI
 * @param {Event} event - Form submit event
 */
async function submitEditSlide(event) {
    event.preventDefault();

    const id = document.getElementById("edit_id").value;
    const slideNumberInput = document.getElementById("edit_slide_number");
    const backgroundColorInput = document.getElementById("edit_background_color");
    const metaCategoryInput = document.getElementById("edit_meta_category");
    const mainTitleInput = document.getElementById("edit_main_title");
    const subTextInput = document.getElementById("edit_sub_text");

    const payload = {
        slide_number: parseInt(slideNumberInput.value, 10),
        background_color: backgroundColorInput.value,
        meta_category: metaCategoryInput.value,
        main_title: mainTitleInput.value,
        sub_text: subTextInput.value || ""
    };

    try {
        const response = await fetch(`${API_BASE_URL}/slides/${id}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData?.detail || `HTTP error! status: ${response.status}`);
        }

        // Close the modal
        closeEditModal();

        // Refresh database record set and update visual preview
        const updatedSlides = await fetchSlides();
        renderSlides(updatedSlides);

    } catch (error) {
        console.error("Error editing slide:", error);
        alert(`Failed to save slide modifications: ${error.message}`);
    }
}

/**
 * Captures the slide card container as PNG and triggers download
 * @param {HTMLElement} slideElement - The DOM element of the slide card
 * @param {number|string} slideNum - Number of slide for filename
 */
async function downloadSlide(slideElement, slideNum) {
    try {
        // Option configurations for highest possible crisp typography export
        const canvas = await html2canvas(slideElement, {
            scale: 3, // Generates high resolution (3x default layout DPI)
            useCORS: true,
            allowTaint: true,
            backgroundColor: null,
            logging: false
        });

        const dataUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.download = `tugaspaus_slide_${slideNum}.png`;
        link.href = dataUrl;
        link.click();
    } catch (error) {
        console.error("Error generating PNG for slide:", error);
        alert("Gagal mengekspor slide menjadi PNG.");
    }
}

/**
 * Captures all slide card containers, wraps them inside a single ZIP archive, and downloads it
 */
async function downloadAllSlides() {
    const downloadAllBtn = document.getElementById("download-all-btn");
    const container = document.getElementById("slides-container");
    if (!downloadAllBtn || !container) return;

    const cards = container.querySelectorAll(".slide-card");
    if (cards.length === 0) {
        alert("Tidak ada slide untuk diunduh.");
        return;
    }

    const originalText = downloadAllBtn.innerHTML;
    downloadAllBtn.disabled = true;

    try {
        const zip = new JSZip();

        // Loop through each card sequentially to render and add to zip
        for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            const slideNum = i + 1;

            // Dynamically report progress on the button interface
            downloadAllBtn.innerHTML = `<span class="btn-icon">⚡</span> Rendering ${slideNum}/${cards.length}...`;

            const canvas = await html2canvas(card, {
                scale: 3, // Generates premium crisp resolution
                useCORS: true,
                allowTaint: true,
                backgroundColor: null,
                logging: false
            });

            // Convert canvas rendering to high-quality blob
            const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
            
            // Add slide PNG file to ZIP archive structure
            zip.file(`tugaspaus_slide_${slideNum}.png`, blob);
        }

        // Pack the ZIP archive and trigger download
        downloadAllBtn.innerHTML = `<span class="btn-icon">📦</span> Packing ZIP...`;
        
        const zipContent = await zip.generateAsync({ type: "blob" });

        const link = document.createElement("a");
        link.download = "tugaspaus_carousel.zip";
        link.href = URL.createObjectURL(zipContent);
        link.click();

    } catch (error) {
        console.error("Error generating ZIP download:", error);
        alert("Gagal mengemas semua slide ke dalam ZIP.");
    } finally {
        // Reset loading button to default state
        downloadAllBtn.innerHTML = originalText;
        downloadAllBtn.disabled = false;
    }
}

/**
 * Collects input values from form and sends a POST request to create a slide
 * @param {Event} event - Form submission event
 */
async function submitSlide(event) {
    event.preventDefault();

    const slideNumberInput = document.getElementById("slide_number");
    const backgroundColorInput = document.getElementById("background_color");
    const metaCategoryInput = document.getElementById("meta_category");
    const mainTitleInput = document.getElementById("main_title");
    const subTextInput = document.getElementById("sub_text");

    const payload = {
        slide_number: parseInt(slideNumberInput.value, 10),
        background_color: backgroundColorInput.value,
        meta_category: metaCategoryInput.value,
        main_title: mainTitleInput.value,
        sub_text: subTextInput.value || ""
    };

    try {
        const response = await fetch(`${API_BASE_URL}/slides`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData?.detail || `HTTP error! status: ${response.status}`);
        }

        // Clear the form fields upon success
        document.getElementById("slide-form").reset();

        // Refresh database record set and update visual preview
        const updatedSlides = await fetchSlides();
        renderSlides(updatedSlides);

    } catch (error) {
        console.error("Error creating slide:", error);
        alert(`Failed to save slide: ${error.message}`);
    }
}

/**
 * Sends a DELETE request to delete a slide by ID
 * @param {string|number} id - Unique ID of slide to delete
 */
async function deleteSlide(id) {
    if (!confirm("Are you sure you want to delete this slide?")) {
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/slides/${id}`, {
            method: "DELETE"
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        // Refresh database record set and update visual preview
        const updatedSlides = await fetchSlides();
        renderSlides(updatedSlides);

    } catch (error) {
        console.error("Error deleting slide:", error);
        alert(`Failed to delete slide: ${error.message}`);
    }
}

/**
 * Simple HTML escape utility to mitigate basic XSS injections
 */
function escapeHTML(str) {
    if (!str) return "";
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

/**
 * Submits the AI generation topic and slide request to backend
 * @param {Event} event - Form submission event
 */
async function generateSlidesWithAI(event) {
    event.preventDefault();

    const topicInput = document.getElementById("ai_topic");
    const numSlidesSelect = document.getElementById("ai_num_slides");
    const submitBtn = document.getElementById("ai-submit-btn");

    if (!topicInput || !numSlidesSelect || !submitBtn) return;

    const topic = topicInput.value.trim();
    const num_slides = parseInt(numSlidesSelect.value, 10);

    if (!topic) {
        alert("Please enter a topic or idea!");
        return;
    }

    // Set premium loading state
    const originalText = submitBtn.textContent;
    submitBtn.textContent = "Generating Carousel with Claude...";
    submitBtn.disabled = true;

    try {
        const response = await fetch(`${API_BASE_URL}/generate-slides`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ topic, num_slides })
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData?.detail || `HTTP error! status: ${response.status}`);
        }

        // Reset the AI input form
        topicInput.value = "";

        // Reload slides and render
        const updatedSlides = await fetchSlides();
        renderSlides(updatedSlides);

    } catch (error) {
        console.error("Error generating slides with AI:", error);
        alert(`AI Generation Failed:\n${error.message}`);
    } finally {
        // Reset loading state
        submitBtn.textContent = originalText;
        submitBtn.disabled = false;
    }
}

/**
 * Initial startup function executing when the page loads
 */
async function init() {
    // Attach form submit handler
    const form = document.getElementById("slide-form");
    if (form) {
        form.addEventListener("submit", submitSlide);
    }

    // Attach AI form submit handler
    const aiForm = document.getElementById("ai-form");
    if (aiForm) {
        aiForm.addEventListener("submit", generateSlidesWithAI);
    }

    // Attach edit modal close and submit handlers
    const editForm = document.getElementById("edit-form");
    if (editForm) {
        editForm.addEventListener("submit", submitEditSlide);
    }

    const modalCloseBtn = document.getElementById("modal-close-btn");
    if (modalCloseBtn) {
        modalCloseBtn.addEventListener("click", closeEditModal);
    }

    const modalCancelBtn = document.getElementById("modal-cancel-btn");
    if (modalCancelBtn) {
        modalCancelBtn.addEventListener("click", closeEditModal);
    }

    // Close modal on overlay click
    const modalOverlay = document.getElementById("edit-modal");
    if (modalOverlay) {
        modalOverlay.addEventListener("click", (e) => {
            if (e.target === modalOverlay) {
                closeEditModal();
            }
        });
    }

    // Attach Download All button handler
    const downloadAllBtn = document.getElementById("download-all-btn");
    if (downloadAllBtn) {
        downloadAllBtn.addEventListener("click", downloadAllSlides);
    }

    // Fetch and display initial slides from SQLite
    const initialSlides = await fetchSlides();
    renderSlides(initialSlides);
}

// Launch init when DOM parsing finishes
document.addEventListener("DOMContentLoaded", init);
