const googleReviewSummaries = document.querySelectorAll("[data-google-review-summary]");

if (googleReviewSummaries.length) {
  fetch("/api/reviews")
    .then((response) => response.ok ? response.json() : null)
    .then((data) => {
      const rating = data?.summary?.rating;
      const count = data?.summary?.review_count;
      if (!data?.ok || !Number.isFinite(rating) || rating < 1 || rating > 5 ||
          !Number.isSafeInteger(count) || count < 1) return;

      const spanish = document.documentElement.lang.startsWith("es");
      const locale = spanish ? "es-EC" : "en";
      const score = new Intl.NumberFormat(locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
      }).format(rating);
      const noun = spanish
        ? (count === 1 ? "reseña" : "reseñas")
        : (count === 1 ? "review" : "reviews");
      const countLabel = `${new Intl.NumberFormat(locale).format(count)} ${noun}`;

      for (const summary of googleReviewSummaries) {
        summary.style.setProperty("--google-star-fill", `${rating / 5 * 100}%`);
        summary.querySelector("[data-google-review-score]").textContent = `${score}/5`;
        summary.querySelector("[data-google-review-count]").textContent = countLabel;
        summary.querySelector("[data-google-review-rating]").hidden = false;
      }
    })
    .catch(() => {
      // The reviews link stays available when the feed cannot be loaded.
    });
}
