(function () {
  "use strict";

  const windows = [
    { key: "day", label: "24 hours", color: "#126c61", dashed: false },
    { key: "week", label: "7 days", color: "#6950a0", dashed: true }
  ];
  const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const observers = new WeakMap();

  function dateLabel(value) {
    return date.format(new Date(value + "T00:00:00Z"));
  }

  function intervalLabel(point) {
    return point.start === point.end ? dateLabel(point.start) : dateLabel(point.start) + " – " + dateLabel(point.end);
  }

  function axisStep(max) {
    const scale = 10 ** Math.floor(Math.log10(max / 3));
    return [1, 2, 2.5, 5, 10].find(factor => factor * scale * 3 >= max) * scale;
  }

  function chartGeometry(width, height, size, max) {
    const left = 41, top = 12, right = width - 12, bottom = height - 29;
    const step = axisStep(max);
    return {
      left, top, right, bottom, step,
      x: index => size === 1 ? (left + right) / 2 : left + index * (right - left) / (size - 1),
      y: value => bottom - value * (bottom - top) / (step * 3)
    };
  }

  function draw(canvas, points, selected, series) {
    const { width, height } = canvas.getBoundingClientRect();
    if (width < 60 || height <= 0) return null;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.scale(ratio, ratio);
    const max = Math.max(1, ...points.flatMap(point => series.map(line => point[line.key].median ?? 0)));
    const grid = chartGeometry(width, height, points.length, max);
    ctx.font = "11px Arial, sans-serif";
    ctx.fillStyle = "#52635b";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let tick = 0; tick <= 3; tick++) {
      const value = grid.step * tick;
      const y = grid.y(value);
      ctx.fillText(compact.format(value), grid.left - 7, y);
      ctx.strokeStyle = "#dce5d9";
      ctx.beginPath();
      ctx.moveTo(grid.left, y);
      ctx.lineTo(grid.right, y);
      ctx.stroke();
    }
    const labelCount = Math.min(points.length, Math.max(2, Math.floor((grid.right - grid.left) / 63)));
    for (let label = 0; label < labelCount; label++) {
      const index = labelCount === 1 ? 0 : Math.round(label * (points.length - 1) / (labelCount - 1));
      ctx.textAlign = label === 0 ? "left" : label === labelCount - 1 ? "right" : "center";
      const point = points[index];
      ctx.fillText(dateLabel(point.start), grid.x(index), grid.bottom + 18);
    }
    ctx.strokeStyle = "#7d8c81";
    ctx.beginPath();
    ctx.moveTo(grid.x(selected), grid.top);
    ctx.lineTo(grid.x(selected), grid.bottom);
    ctx.stroke();
    series.forEach(window => {
      let started = false;
      ctx.beginPath();
      ctx.strokeStyle = window.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(window.dashed ? [5, 3] : []);
      points.forEach((point, index) => {
        const value = point[window.key].median;
        if (value === null) { started = false; return; }
        ctx[started ? "lineTo" : "moveTo"](grid.x(index), grid.y(value));
        started = true;
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = window.color;
      points.forEach((point, index) => {
        const value = point[window.key].median;
        if (value === null) return;
        ctx.beginPath();
        ctx.arc(grid.x(index), grid.y(value), index === selected ? 4 : 2, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    return grid;
  }

  function attach(card, points, onOpen, observer, options) {
    if (!card) return;
    const plot = card.querySelector(".postTrendPlot");
    if (!plot) return;
    const canvas = plot.querySelector("canvas");
    const output = card.querySelector(".postTrendReadout");
    const button = card.querySelector(".postTrendPosts");
    const series = options.series || windows;
    const latest = options.preferredSeries ? points.findLastIndex(point => point[options.preferredSeries].measured) : -1;
    let selected = latest >= 0 ? latest : points.findLastIndex(point => series.some(line => point[line.key].measured));
    if (selected < 0) selected = 0;
    let grid;

    function refresh() {
      const point = points[selected];
      output.querySelector(".postTrendDate").textContent = intervalLabel(point);
      series.forEach(window => {
        const metric = point[window.key], box = output.querySelector("[data-window='" + window.key + "']");
        box.querySelector("strong").textContent = metric.median === null ? "—" : number.format(metric.median);
        box.querySelector("small").textContent = options.describe?.(point, window.key) ??
          (metric.eligible ? metric.measured + "/" + metric.eligible + " measured" : "No eligible posts");
      });
      if (button) button.disabled = !series.some(line => point[line.key].measured);
      options.onSelection?.(output, point);
      grid = draw(canvas, points, selected, series);
    }
    function select(index) {
      index = Math.max(0, Math.min(points.length - 1, index));
      if (index === selected) return;
      selected = index;
      refresh();
    }
    function pointer(event) {
      if (!grid || points.length < 2) return;
      const x = event.clientX - canvas.getBoundingClientRect().left;
      select(Math.round((x - grid.left) * (points.length - 1) / (grid.right - grid.left)));
    }
    plot.addEventListener("pointermove", event => { if (event.pointerType === "mouse") pointer(event); });
    plot.addEventListener("pointerdown", pointer);
    plot.addEventListener("keydown", event => {
      const index = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: points.length - 1 }[event.key];
      if (index === undefined) return;
      event.preventDefault();
      select(index);
    });
    if (button && onOpen) button.addEventListener("click", () => onOpen(points[selected], intervalLabel(points[selected])));
    observer.observe(canvas);
    canvas.addEventListener("plot-resize", refresh);
    refresh();
  }

  window.MBWMediaTrend = {
    mount(host, series, onOpen, options = {}) {
      observers.get(host)?.disconnect();
      const observer = new ResizeObserver(entries => entries.forEach(entry => entry.target.dispatchEvent(new Event("plot-resize"))));
      observers.set(host, observer);
      series.forEach(row => attach(host.querySelector("[data-trend-platform='" + row.key + "']"), row.points, onOpen, observer, options));
    }
  };
})();
