(() => {
  "use strict";

  function addSwipe(surface, previous, next) {
    let startX;
    surface.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse") return;
      startX = event.clientX;
      surface.setPointerCapture(event.pointerId);
    });
    surface.addEventListener("pointercancel", () => { startX = undefined; });
    surface.addEventListener("pointerup", event => {
      if (startX === undefined) return;
      const distance = event.clientX - startX;
      startX = undefined;
      if (distance > 40) previous();
      if (distance < -40) next();
    });
  }

  function setupPreview(root) {
    const viewport = root.querySelector(".recViewport");
    const track = root.querySelector(".recTrack");
    const slides = [...root.querySelectorAll(".recSlide")];
    const dots = [...root.querySelectorAll(".recDot")];
    const delay = Number(root.dataset.interval) || 3500;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let index = 0;
    let timer;
    let inView = false;
    let interacted = false;

    function showSlide(newIndex) {
      index = (newIndex + slides.length) % slides.length;
      const active = slides[index];
      const source = active.querySelector("img").getAttribute("src");
      active.style.setProperty("--lodging-preview-photo", "url(" + JSON.stringify(source) + ")");
      track.style.transform = "translateX(" + (-index * 100) + "%)";
      slides.forEach((slide, position) => slide.setAttribute("aria-hidden", String(position !== index)));
      dots.forEach((dot, position) => dot.classList.toggle("active", position === index));
    }

    function stop() {
      window.clearInterval(timer);
      timer = undefined;
    }

    function syncAutoplay() {
      stop();
      if (inView && !interacted && !reducedMotion.matches && !root.matches(":hover, :focus-within")) {
        timer = window.setInterval(() => showSlide(index + 1), delay);
      }
    }

    function select(newIndex) {
      interacted = true;
      stop();
      showSlide(newIndex);
    }

    const previous = () => select(index - 1);
    const next = () => select(index + 1);
    root.querySelector(".recNav.prev")?.addEventListener("click", previous);
    root.querySelector(".recNav.next")?.addEventListener("click", next);
    addSwipe(viewport, previous, next);
    showSlide(0);

    if (slides.length < 2) return;
    ["mouseenter", "mouseleave", "focusin", "focusout"].forEach(event => root.addEventListener(event, syncAutoplay));
    reducedMotion.addEventListener("change", syncAutoplay);
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        syncAutoplay();
      }, { threshold: 0.25 });
      observer.observe(root);
    } else {
      inView = true;
      syncAutoplay();
    }
  }

  function setupPropertyGallery(root) {
    const slides = [...root.querySelectorAll(".heroSlide")];
    const dots = [...root.querySelectorAll(".carouselDot")];
    let index = 0;

    // Photos can have different heights. Advance only on visitor input so
    // photos and everything below them stay still while someone is reading.
    function showSlide(newIndex) {
      index = (newIndex + slides.length) % slides.length;
      slides.forEach((slide, position) => slide.classList.toggle("is-active", position === index));
      dots.forEach((dot, position) => dot.setAttribute("aria-current", String(position === index)));
    }

    const previous = () => showSlide(index - 1);
    const next = () => showSlide(index + 1);
    root.querySelector(".carouselBtn.prev")?.addEventListener("click", previous);
    root.querySelector(".carouselBtn.next")?.addEventListener("click", next);
    dots.forEach((dot, position) => dot.addEventListener("click", () => showSlide(position)));
    slides.forEach(slide => addSwipe(slide, previous, next));
  }

  document.querySelectorAll('[data-lodging-media="hub"] .recCarousel').forEach(setupPreview);
  document.querySelectorAll('[data-lodging-media="detail"] .heroCarousel[data-carousel]').forEach(setupPropertyGallery);
})();
