const STORAGE_KEY = "knit-dot-tool-state";

const appState = {
  rows: 60,
  cols: 40,
  cellWidth: 16,
  cellHeight: 16,
  grid: [],
  activeTool: "draw",
  showGrid: true,
  scale: 1,
  maxScale: 6,
  offsetX: 0,
  offsetY: 0,
  pointerMode: null,
  activePointers: new Map(),
  gestureStartCenterX: 0,
  gestureStartCenterY: 0,
  gestureStartOffsetX: 0,
  gestureStartOffsetY: 0,
  drawPointerId: null,
  lastPaintedCellKey: "",
  pendingDrawPoint: null,
  hasPaintedInStroke: false,
  touchMode: null,
  touchGestureStartCenterX: 0,
  touchGestureStartCenterY: 0,
  touchGestureStartOffsetX: 0,
  touchGestureStartOffsetY: 0,
  touchPendingDrawPoint: null,
  touchHasPaintedInStroke: false,
};

const elements = {
  canvasViewport: document.getElementById("canvasViewport"),
  canvasLayers: document.getElementById("canvasLayers"),
  cellsCanvas: document.getElementById("cellsCanvas"),
  gridCanvas: document.getElementById("gridCanvas"),
  rowsInput: document.getElementById("rowsInput"),
  colsInput: document.getElementById("colsInput"),
  cellWidthInput: document.getElementById("cellWidthInput"),
  cellHeightInput: document.getElementById("cellHeightInput"),
  applyGridButton: document.getElementById("applyGridButton"),
  clearGridButton: document.getElementById("clearGridButton"),
  drawToolButton: document.getElementById("drawToolButton"),
  eraseToolButton: document.getElementById("eraseToolButton"),
  gridToggleButton: document.getElementById("gridToggleButton"),
  zoomOutButton: document.getElementById("zoomOutButton"),
  zoomInButton: document.getElementById("zoomInButton"),
  openSettingsButton: document.getElementById("openSettingsButton"),
  closeSettingsButton: document.getElementById("closeSettingsButton"),
  resetViewButton: document.getElementById("resetViewButton"),
  exportJpegButton: document.getElementById("exportJpegButton"),
  exportPngButton: document.getElementById("exportPngButton"),
  bottomToolbar: document.querySelector(".bottom-toolbar"),
  statusText: document.getElementById("statusText"),
  gridSummary: document.getElementById("gridSummary"),
  zoomSummary: document.getElementById("zoomSummary"),
  settingsDialog: document.getElementById("settingsDialog"),
  dialogBackdrop: document.getElementById("dialogBackdrop"),
};

const cellsContext = elements.cellsCanvas.getContext("2d", { alpha: false });
const gridContext = elements.gridCanvas.getContext("2d", { alpha: true });

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createGrid(rows, cols, previousGrid = []) {
  return Array.from({ length: rows }, (_, rowIndex) =>
    Array.from({ length: cols }, (_, colIndex) => previousGrid[rowIndex]?.[colIndex] ?? 0)
  );
}

function getLogicalCanvasSize() {
  return {
    width: appState.cols * appState.cellWidth,
    height: appState.rows * appState.cellHeight,
  };
}

function configureCanvas(canvas, context) {
  const { width, height } = getLogicalCanvasSize();
  const pixelRatio = window.devicePixelRatio || 1;

  canvas.width = Math.max(1, Math.round(width * pixelRatio));
  canvas.height = Math.max(1, Math.round(height * pixelRatio));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.imageSmoothingEnabled = false;
}

function resizeCanvases() {
  const { width, height } = getLogicalCanvasSize();

  configureCanvas(elements.cellsCanvas, cellsContext);
  configureCanvas(elements.gridCanvas, gridContext);
  elements.canvasLayers.style.width = `${width}px`;
  elements.canvasLayers.style.height = `${height}px`;
}

function drawCells() {
  const { width, height } = getLogicalCanvasSize();

  cellsContext.clearRect(0, 0, width, height);
  cellsContext.fillStyle = "#fffdfa";
  cellsContext.fillRect(0, 0, width, height);

  for (let row = 0; row < appState.rows; row += 1) {
    for (let col = 0; col < appState.cols; col += 1) {
      if (appState.grid[row][col] !== 1) {
        continue;
      }

      cellsContext.fillStyle = "#111111";
      cellsContext.fillRect(col * appState.cellWidth, row * appState.cellHeight, appState.cellWidth, appState.cellHeight);
    }
  }
}

function drawCell(row, col) {
  const x = col * appState.cellWidth;
  const y = row * appState.cellHeight;

  cellsContext.fillStyle = appState.grid[row][col] === 1 ? "#111111" : "#fffdfa";
  cellsContext.fillRect(x, y, appState.cellWidth, appState.cellHeight);
}

function drawGridOverlay() {
  const { width, height } = getLogicalCanvasSize();

  gridContext.clearRect(0, 0, width, height);
  if (!appState.showGrid) {
    return;
  }

  gridContext.strokeStyle = "rgba(29, 29, 27, 0.16)";
  gridContext.lineWidth = 1;
  gridContext.beginPath();

  for (let row = 0; row <= appState.rows; row += 1) {
    const y = row * appState.cellHeight + 0.5;
    gridContext.moveTo(0, y);
    gridContext.lineTo(width, y);
  }

  for (let col = 0; col <= appState.cols; col += 1) {
    const x = col * appState.cellWidth + 0.5;
    gridContext.moveTo(x, 0);
    gridContext.lineTo(x, height);
  }

  gridContext.stroke();
  gridContext.strokeStyle = "rgba(29, 29, 27, 0.3)";
  gridContext.strokeRect(0.5, 0.5, Math.max(0, width - 1), Math.max(0, height - 1));
}

function redrawCanvases() {
  drawCells();
  drawGridOverlay();
}

function updateLayerTransform() {
  elements.canvasLayers.style.transform = `translate3d(${appState.offsetX}px, ${appState.offsetY}px, 0) scale(${appState.scale})`;
  elements.zoomSummary.textContent = `${Math.round(appState.scale * 100)}%`;
}

function getViewportMetrics() {
  const viewportRect = elements.canvasViewport.getBoundingClientRect();
  const toolbarRect = elements.bottomToolbar.getBoundingClientRect();
  const toolbarReserve = Math.max(viewportRect.bottom - toolbarRect.top, 0) + 16;
  return {
    viewportRect,
    availableWidth: Math.max(viewportRect.width - 24, 120),
    availableHeight: Math.max(viewportRect.height - toolbarReserve - 24, 120),
  };
}

function getMinimumZoomScale() {
  const { width, height } = getLogicalCanvasSize();
  const { availableWidth, availableHeight } = getViewportMetrics();
  const scaleToFitLongSide = width >= height ? availableWidth / width : availableHeight / height;
  return clamp(scaleToFitLongSide, 0.05, appState.maxScale);
}

function fitCanvasToViewport() {
  const { width, height } = getLogicalCanvasSize();
  const { viewportRect, availableWidth, availableHeight } = getViewportMetrics();
  const minScale = getMinimumZoomScale();
  const fitScale = clamp(Math.min(availableWidth / width, availableHeight / height, 1), minScale, appState.maxScale);

  appState.scale = fitScale;
  appState.offsetX = Math.max((viewportRect.width - width * fitScale) / 2, 12);
  appState.offsetY = Math.max((availableHeight - height * fitScale) / 2, 12);
  updateLayerTransform();
}

function updateSummary() {
  elements.gridSummary.textContent = `${appState.cols} x ${appState.rows}`;
}

function setStatus(message) {
  elements.statusText.textContent = message;
}

function syncInputs() {
  elements.colsInput.value = String(appState.cols);
  elements.rowsInput.value = String(appState.rows);
  elements.cellWidthInput.value = String(appState.cellWidth);
  elements.cellHeightInput.value = String(appState.cellHeight);
}

function readSettingsFromInputs() {
  return {
    cols: clamp(Number.parseInt(elements.colsInput.value, 10) || appState.cols, 1, 300),
    rows: clamp(Number.parseInt(elements.rowsInput.value, 10) || appState.rows, 1, 300),
    cellWidth: clamp(Number.parseInt(elements.cellWidthInput.value, 10) || appState.cellWidth, 2, 80),
    cellHeight: clamp(Number.parseInt(elements.cellHeightInput.value, 10) || appState.cellHeight, 2, 80),
  };
}

function updateToolButtons() {
  const isDrawTool = appState.activeTool === "draw";
  elements.drawToolButton.classList.toggle("active", isDrawTool);
  elements.eraseToolButton.classList.toggle("active", !isDrawTool);
  elements.drawToolButton.setAttribute("aria-pressed", String(isDrawTool));
  elements.eraseToolButton.setAttribute("aria-pressed", String(!isDrawTool));
}

function updateGridButton() {
  elements.gridToggleButton.classList.toggle("active", appState.showGrid);
  elements.gridToggleButton.setAttribute("aria-pressed", String(appState.showGrid));
  elements.gridCanvas.style.display = appState.showGrid ? "block" : "none";
}

function setActiveTool(tool) {
  appState.activeTool = tool;
  updateToolButtons();
  saveToLocal();
}

function applyGridSettings(nextSettings) {
  appState.rows = nextSettings.rows;
  appState.cols = nextSettings.cols;
  appState.cellWidth = nextSettings.cellWidth;
  appState.cellHeight = nextSettings.cellHeight;
  appState.grid = createGrid(appState.rows, appState.cols, appState.grid);

  syncInputs();
  resizeCanvases();
  redrawCanvases();
  updateSummary();
  fitCanvasToViewport();
  saveToLocal();
}

function setCellValue(row, col, value) {
  if (row < 0 || col < 0 || row >= appState.rows || col >= appState.cols) {
    return;
  }

  if (appState.grid[row][col] === value) {
    return;
  }

  appState.grid[row][col] = value;
  drawCell(row, col);
}

function getViewportPoint(clientX, clientY) {
  const rect = elements.canvasViewport.getBoundingClientRect();
  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
  };
}

function viewportToCanvas(viewX, viewY) {
  return {
    x: (viewX - appState.offsetX) / appState.scale,
    y: (viewY - appState.offsetY) / appState.scale,
  };
}

function getCellFromClientPoint(clientX, clientY) {
  const viewportPoint = getViewportPoint(clientX, clientY);
  const canvasPoint = viewportToCanvas(viewportPoint.x, viewportPoint.y);
  const col = Math.floor(canvasPoint.x / appState.cellWidth);
  const row = Math.floor(canvasPoint.y / appState.cellHeight);

  if (row < 0 || col < 0 || row >= appState.rows || col >= appState.cols) {
    return null;
  }

  return { row, col };
}

function paintCellAt(clientX, clientY) {
  const cell = getCellFromClientPoint(clientX, clientY);
  if (!cell) {
    return;
  }

  const cellKey = `${cell.row}:${cell.col}`;
  if (cellKey === appState.lastPaintedCellKey) {
    return;
  }

  setCellValue(cell.row, cell.col, appState.activeTool === "draw" ? 1 : 0);
  appState.lastPaintedCellKey = cellKey;
}

function saveToLocal() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      rows: appState.rows,
      cols: appState.cols,
      cellWidth: appState.cellWidth,
      cellHeight: appState.cellHeight,
      activeTool: appState.activeTool,
      showGrid: appState.showGrid,
      grid: appState.grid,
    })
  );
}

function loadFromLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return false;
    }

    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.grid)) {
      return false;
    }

    appState.rows = clamp(parsed.rows ?? 60, 1, 300);
    appState.cols = clamp(parsed.cols ?? 40, 1, 300);
    appState.cellWidth = clamp(parsed.cellWidth ?? 16, 2, 80);
    appState.cellHeight = clamp(parsed.cellHeight ?? 16, 2, 80);
    appState.activeTool = parsed.activeTool === "erase" ? "erase" : "draw";
    appState.showGrid = parsed.showGrid !== false;
    appState.grid = createGrid(appState.rows, appState.cols, parsed.grid);
    syncInputs();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

function renderPattern(targetContext, width, height, showGrid) {
  targetContext.clearRect(0, 0, width, height);
  targetContext.fillStyle = "#ffffff";
  targetContext.fillRect(0, 0, width, height);

  for (let row = 0; row < appState.rows; row += 1) {
    for (let col = 0; col < appState.cols; col += 1) {
      if (appState.grid[row][col] !== 1) {
        continue;
      }

      targetContext.fillStyle = "#111111";
      targetContext.fillRect(col * appState.cellWidth, row * appState.cellHeight, appState.cellWidth, appState.cellHeight);
    }
  }

  if (!showGrid) {
    return;
  }

  targetContext.strokeStyle = "rgba(29, 29, 27, 0.16)";
  targetContext.lineWidth = 1;
  targetContext.beginPath();

  for (let row = 0; row <= appState.rows; row += 1) {
    const y = row * appState.cellHeight + 0.5;
    targetContext.moveTo(0, y);
    targetContext.lineTo(width, y);
  }

  for (let col = 0; col <= appState.cols; col += 1) {
    const x = col * appState.cellWidth + 0.5;
    targetContext.moveTo(x, 0);
    targetContext.lineTo(x, height);
  }

  targetContext.stroke();
  targetContext.strokeStyle = "rgba(29, 29, 27, 0.3)";
  targetContext.strokeRect(0.5, 0.5, Math.max(0, width - 1), Math.max(0, height - 1));
}

function exportImage(type) {
  const { width, height } = getLogicalCanvasSize();
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = width;
  exportCanvas.height = height;
  const exportContext = exportCanvas.getContext("2d", { alpha: false });

  renderPattern(exportContext, width, height, appState.showGrid);

  const mimeType = type === "jpeg" ? "image/jpeg" : "image/png";
  const extension = type === "jpeg" ? "jpg" : "png";
  const url = exportCanvas.toDataURL(mimeType, 0.92);
  const link = document.createElement("a");
  link.href = url;
  link.download = `knit-pattern-${appState.cols}x${appState.rows}.${extension}`;
  link.click();
}

function scaleAroundViewportPoint(nextScale, viewportX, viewportY) {
  const clampedScale = clamp(nextScale, getMinimumZoomScale(), appState.maxScale);
  const canvasX = (viewportX - appState.offsetX) / appState.scale;
  const canvasY = (viewportY - appState.offsetY) / appState.scale;

  appState.scale = clampedScale;
  appState.offsetX = viewportX - canvasX * clampedScale;
  appState.offsetY = viewportY - canvasY * clampedScale;
  updateLayerTransform();
}

function getCenter(pointA, pointB) {
  return {
    x: (pointA.x + pointB.x) / 2,
    y: (pointA.y + pointB.y) / 2,
  };
}

function handlePointerDown(event) {
  if (event.pointerType === "touch") {
    return;
  }

  elements.canvasViewport.setPointerCapture(event.pointerId);
  const point = getViewportPoint(event.clientX, event.clientY);
  appState.activePointers.set(event.pointerId, point);

  if (appState.activePointers.size === 1) {
    appState.pointerMode = "draw";
    appState.drawPointerId = event.pointerId;
    appState.lastPaintedCellKey = "";
    appState.pendingDrawPoint = { clientX: event.clientX, clientY: event.clientY };
    appState.hasPaintedInStroke = false;
    return;
  }

  if (appState.activePointers.size === 2) {
    appState.pointerMode = "gesture";
    appState.drawPointerId = null;
    appState.lastPaintedCellKey = "";
    appState.pendingDrawPoint = null;
    appState.hasPaintedInStroke = false;

    const [pointA, pointB] = Array.from(appState.activePointers.values());
    const center = getCenter(pointA, pointB);
    appState.gestureStartCenterX = center.x;
    appState.gestureStartCenterY = center.y;
    appState.gestureStartOffsetX = appState.offsetX;
    appState.gestureStartOffsetY = appState.offsetY;
  }
}

function handlePointerMove(event) {
  if (event.pointerType === "touch") {
    return;
  }

  if (!appState.activePointers.has(event.pointerId)) {
    return;
  }

  const point = getViewportPoint(event.clientX, event.clientY);
  appState.activePointers.set(event.pointerId, point);

  if (appState.pointerMode === "draw" && appState.drawPointerId === event.pointerId && appState.activePointers.size === 1) {
    if (!appState.hasPaintedInStroke && appState.pendingDrawPoint) {
      paintCellAt(appState.pendingDrawPoint.clientX, appState.pendingDrawPoint.clientY);
      appState.hasPaintedInStroke = true;
    }
    paintCellAt(event.clientX, event.clientY);
    return;
  }

  if (appState.pointerMode === "gesture" && appState.activePointers.size >= 2) {
    const [pointA, pointB] = Array.from(appState.activePointers.values());
    const center = getCenter(pointA, pointB);
    const centerDeltaX = center.x - appState.gestureStartCenterX;
    const centerDeltaY = center.y - appState.gestureStartCenterY;
    appState.offsetX = appState.gestureStartOffsetX + centerDeltaX;
    appState.offsetY = appState.gestureStartOffsetY + centerDeltaY;
    updateLayerTransform();
    return;
  }
}

function finishPointer(pointerId) {
  if (elements.canvasViewport.hasPointerCapture(pointerId)) {
    elements.canvasViewport.releasePointerCapture(pointerId);
  }

  if (appState.pointerMode === "draw" && appState.drawPointerId === pointerId && !appState.hasPaintedInStroke && appState.pendingDrawPoint) {
    paintCellAt(appState.pendingDrawPoint.clientX, appState.pendingDrawPoint.clientY);
    appState.hasPaintedInStroke = true;
  }

  appState.activePointers.delete(pointerId);

  if (appState.activePointers.size === 0) {
    appState.pointerMode = null;
    appState.drawPointerId = null;
    appState.lastPaintedCellKey = "";
    appState.pendingDrawPoint = null;
    appState.hasPaintedInStroke = false;
    saveToLocal();
    return;
  }

  if (appState.activePointers.size === 1) {
    appState.pointerMode = null;
    appState.drawPointerId = null;
    appState.pendingDrawPoint = null;
    appState.hasPaintedInStroke = false;
  }
}

function handlePointerUp(event) {
  if (event.pointerType === "touch") {
    return;
  }

  finishPointer(event.pointerId);
}

function beginTouchGesture(touches) {
  const pointA = getViewportPoint(touches[0].clientX, touches[0].clientY);
  const pointB = getViewportPoint(touches[1].clientX, touches[1].clientY);
  const center = getCenter(pointA, pointB);

  appState.touchMode = "gesture";
  appState.touchPendingDrawPoint = null;
  appState.touchHasPaintedInStroke = false;
  appState.touchGestureStartCenterX = center.x;
  appState.touchGestureStartCenterY = center.y;
  appState.touchGestureStartOffsetX = appState.offsetX;
  appState.touchGestureStartOffsetY = appState.offsetY;
}

function handleTouchStart(event) {
  event.preventDefault();

  if (event.touches.length === 1) {
    const touch = event.touches[0];
    appState.touchMode = "draw";
    appState.touchPendingDrawPoint = { clientX: touch.clientX, clientY: touch.clientY };
    appState.touchHasPaintedInStroke = false;
    appState.lastPaintedCellKey = "";
    return;
  }

  if (event.touches.length >= 2) {
    beginTouchGesture(event.touches);
  }
}

function handleTouchMove(event) {
  event.preventDefault();

  if (appState.touchMode === "draw" && event.touches.length === 1) {
    const touch = event.touches[0];
    if (!appState.touchHasPaintedInStroke && appState.touchPendingDrawPoint) {
      paintCellAt(appState.touchPendingDrawPoint.clientX, appState.touchPendingDrawPoint.clientY);
      appState.touchHasPaintedInStroke = true;
    }
    paintCellAt(touch.clientX, touch.clientY);
    return;
  }

  if (event.touches.length >= 2) {
    if (appState.touchMode !== "gesture") {
      beginTouchGesture(event.touches);
    }

    const pointA = getViewportPoint(event.touches[0].clientX, event.touches[0].clientY);
    const pointB = getViewportPoint(event.touches[1].clientX, event.touches[1].clientY);
    const center = getCenter(pointA, pointB);
    const centerDeltaX = center.x - appState.touchGestureStartCenterX;
    const centerDeltaY = center.y - appState.touchGestureStartCenterY;

    appState.offsetX = appState.touchGestureStartOffsetX + centerDeltaX;
    appState.offsetY = appState.touchGestureStartOffsetY + centerDeltaY;
    updateLayerTransform();
  }
}

function handleTouchEnd(event) {
  event.preventDefault();

  if (appState.touchMode === "draw" && event.touches.length === 0 && !appState.touchHasPaintedInStroke && appState.touchPendingDrawPoint) {
    paintCellAt(appState.touchPendingDrawPoint.clientX, appState.touchPendingDrawPoint.clientY);
    appState.touchHasPaintedInStroke = true;
  }

  if (event.touches.length >= 2) {
    beginTouchGesture(event.touches);
    return;
  }

  if (event.touches.length === 1) {
    appState.touchMode = null;
    appState.touchPendingDrawPoint = null;
    appState.touchHasPaintedInStroke = false;
    saveToLocal();
    return;
  }

  appState.touchMode = null;
  appState.touchPendingDrawPoint = null;
  appState.touchHasPaintedInStroke = false;
  saveToLocal();
}

function openSettings() {
  syncInputs();
  elements.settingsDialog.hidden = false;
  elements.dialogBackdrop.hidden = false;
  elements.settingsDialog.setAttribute("aria-hidden", "false");
  document.body.classList.add("is-modal-open");
}

function closeSettings() {
  elements.settingsDialog.hidden = true;
  elements.dialogBackdrop.hidden = true;
  elements.settingsDialog.setAttribute("aria-hidden", "true");
  document.body.classList.remove("is-modal-open");
}

function toggleGrid() {
  appState.showGrid = !appState.showGrid;
  updateGridButton();
  drawGridOverlay();
  saveToLocal();
  setStatus(appState.showGrid ? "グリッドを表示しました" : "グリッドを非表示にしました");
}

function attachEvents() {
  elements.applyGridButton.addEventListener("click", () => {
    applyGridSettings(readSettingsFromInputs());
    closeSettings();
    setStatus("サイズ設定を更新しました");
  });

  elements.clearGridButton.addEventListener("click", () => {
    appState.grid = createGrid(appState.rows, appState.cols);
    drawCells();
    saveToLocal();
    setStatus("全セルを白に戻しました");
  });

  elements.drawToolButton.addEventListener("click", () => setActiveTool("draw"));
  elements.eraseToolButton.addEventListener("click", () => setActiveTool("erase"));
  elements.gridToggleButton.addEventListener("click", toggleGrid);

  elements.zoomOutButton.addEventListener("click", () => {
    const viewportRect = elements.canvasViewport.getBoundingClientRect();
    scaleAroundViewportPoint(appState.scale - 0.2, viewportRect.width / 2, viewportRect.height / 2);
  });

  elements.zoomInButton.addEventListener("click", () => {
    const viewportRect = elements.canvasViewport.getBoundingClientRect();
    scaleAroundViewportPoint(appState.scale + 0.2, viewportRect.width / 2, viewportRect.height / 2);
  });

  elements.openSettingsButton.addEventListener("click", openSettings);
  elements.closeSettingsButton.addEventListener("click", closeSettings);
  elements.dialogBackdrop.addEventListener("click", closeSettings);

  elements.resetViewButton.addEventListener("click", () => {
    fitCanvasToViewport();
    setStatus("表示位置とズームをリセットしました");
  });

  elements.exportJpegButton.addEventListener("click", () => exportImage("jpeg"));
  elements.exportPngButton.addEventListener("click", () => exportImage("png"));

  elements.canvasViewport.addEventListener("pointerdown", handlePointerDown);
  elements.canvasViewport.addEventListener("pointermove", handlePointerMove);
  elements.canvasViewport.addEventListener("pointerup", handlePointerUp);
  elements.canvasViewport.addEventListener("pointercancel", handlePointerUp);
  elements.canvasViewport.addEventListener("pointerleave", (event) => {
    if (appState.pointerMode === "draw" && appState.drawPointerId === event.pointerId) {
      finishPointer(event.pointerId);
    }
  });
  elements.canvasViewport.addEventListener("touchstart", handleTouchStart, { passive: false });
  elements.canvasViewport.addEventListener("touchmove", handleTouchMove, { passive: false });
  elements.canvasViewport.addEventListener("touchend", handleTouchEnd, { passive: false });
  elements.canvasViewport.addEventListener("touchcancel", handleTouchEnd, { passive: false });

  window.addEventListener("resize", fitCanvasToViewport);
  window.addEventListener("beforeunload", saveToLocal);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.settingsDialog.hidden) {
      closeSettings();
    }
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch((error) => {
        console.error(error);
      });
    });
  }
}

function initialize() {
  const restored = loadFromLocal();
  if (!restored) {
    appState.grid = createGrid(appState.rows, appState.cols);
    syncInputs();
  }

  resizeCanvases();
  redrawCanvases();
  updateSummary();
  updateToolButtons();
  updateGridButton();
  fitCanvasToViewport();
  attachEvents();
  registerServiceWorker();
  setStatus("1本指で描画、2本指で視点移動、ズームは下のボタンで行います");
}

initialize();
