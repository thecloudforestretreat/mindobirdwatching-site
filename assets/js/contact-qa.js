(() => {
  const match = /^#contact-qa=((\d{13})\.[a-f0-9-]{36}\.[a-f0-9]{64})$/.exec(location.hash);
  if (!match) return;
  const [, marker, expiry] = match;
  // Remove the credential before any analytics or third-party scripts run.
  history.replaceState(history.state, "", location.pathname + location.search + "#contactForm");

  document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("contactForm");
    const notice = document.getElementById("contactQaNotice");
    if (!form || !notice) return;
    notice.hidden = false;
    const expired = () => {
      if (Date.now() < Number(expiry)) return false;
      notice.textContent = notice.dataset.expired;
      return true;
    };
    expired();
    form.addEventListener("submit", event => {
      if (!expired()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    form.addEventListener("formdata", event => {
      event.formData.set("contact_qa", marker);
    });
  }, { once: true });
})();
