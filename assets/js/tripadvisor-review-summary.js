const tripadvisorReviewSummaries = document.querySelectorAll("[data-tripadvisor-rating]");

if (tripadvisorReviewSummaries.length) {
  fetch("/assets/data/tripadvisor-ratings.json")
    .then((response) => response.ok ? response.json() : null)
    .then((ratings) => {
      const spanish = document.documentElement.lang.startsWith("es");
      const locale = spanish ? "es-EC" : "en";
      const scoreFormat = new Intl.NumberFormat(locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
      });
      const countFormat = new Intl.NumberFormat(locale);

      for (const summary of tripadvisorReviewSummaries) {
        const entry = ratings?.[summary.dataset.tripadvisorRating];
        const rating = entry?.rating;
        const count = entry?.review_count;
        if (!Number.isFinite(rating) || rating < 1 || rating > 5 ||
            !Number.isSafeInteger(count) || count < 1) continue;

        const score = summary.querySelector("[data-tripadvisor-score]");
        const countLabel = summary.querySelector("[data-tripadvisor-count]");
        const ratingRow = summary.querySelector("[data-tripadvisor-score-row]");
        if (!score || !countLabel || !ratingRow) continue;

        const noun = spanish
          ? (count === 1 ? "reseña" : "reseñas")
          : (count === 1 ? "review" : "reviews");
        score.textContent = `${scoreFormat.format(rating)}/5`;
        countLabel.textContent = `${countFormat.format(count)} ${noun}`;
        summary.style.setProperty("--tripadvisor-bubble-fill", `${rating / 5 * 100}%`);
        ratingRow.hidden = false;
      }
    })
    .catch(() => {
      // Keep the direct review link usable if the rating file is unavailable.
    });
}
