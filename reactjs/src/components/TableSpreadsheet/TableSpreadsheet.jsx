import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import useHeightObserver from "../../hooks/useHeightObserver";
// react-window removed to avoid runtime issues; we render paginated rows directly

function TableSpreadsheet(props) {
  // Defensive: always provide a valid data object
  const data =
    props.data && typeof props.data.length === "number" && typeof props.data.getRow === "function"
      ? props.data
      : { length: 0, getRow: () => [] };
  const tableRef = useRef(null);
  const tableHeight = useHeightObserver(tableRef, props && props.onHeightChange);
  const [rowHeight, setRowHeight] = useState(24);
  let maxRows = Math.max(0, Math.floor(tableHeight / rowHeight) - 2);
  if (maxRows < 1) maxRows = 1;

  const [page, setPage] = useState(1);
  const [pageMultiplier, setPageMultiplier] = useState(1);
  const [selectedRowsPerPage, setSelectedRowsPerPage] = useState("auto");
  const rowsPerPage = selectedRowsPerPage === "auto" ? maxRows : Number(selectedRowsPerPage);
  const [maxPages, setMaxPages] = useState(1);

  // Allowed page multipliers: powers of 10 up to maxPages
  const allowedMultipliers = useMemo(() => {
    const arr = [];
    let m = 1;
    while (m <= Math.max(1, maxPages)) {
      arr.push(m);
      m *= 10;
    }
    return arr;
  }, [maxPages]);

  // lazy data provider to avoid materializing big arrays in memory
  const dataRef = useRef(data);
  // Keep dataRef.current in sync with data
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // columns are kept in state so we can resize them
  const [tableData, setTableData] = useState({
    rows: [],
    // start with a sane default; real count will sync to data below
    columns: Array(20)
      .fill(null)
      .map((_, index) => ({
        columnId: index + 1,
        label: `Column ${index + 1}`,
        width: 100,
      })),
  });

  // Ensure the column count matches the data (prevents grid wrapping to a new row)
  useEffect(() => {
    const firstRow = dataRef.current && typeof dataRef.current.getRow === "function" ? dataRef.current.getRow(0) : null;
    const desiredCount = Array.isArray(firstRow) ? firstRow.length : tableData.columns.length;
    if (!desiredCount || desiredCount === tableData.columns.length) return;

    setTableData((prev) => {
      // Preserve existing widths/labels for existing columns; create new ones as needed
      const next = [];
      for (let i = 0; i < desiredCount; i++) {
        const existing = prev.columns[i];
        if (existing) {
          next.push(existing);
        } else {
          next.push({ columnId: i + 1, label: `Column ${i + 1}`, width: 100 });
        }
      }
      return { ...prev, columns: next };
    });
  }, [data, tableData.columns.length]);

  // refs for drag-resizing
  const resizingCol = useRef(null); // { columnId, startX, startWidth }
  const resizingRowRef = useRef(null); // { startY, startHeight }

  // O(1) Spaltenzugriff
  const columnsById = useMemo(() => {
    const m = new Map();
    for (const c of tableData.columns) m.set(c.columnId, c);
    return m;
  }, [tableData.columns]);

  // build a shared CSS grid template to keep header and rows aligned
  const gridTemplate = useMemo(() => tableData.columns.map((c) => `${c.width}px`).join(" "), [tableData.columns]);
  const totalTableWidth = useMemo(() => tableData.columns.reduce((s, c) => s + c.width, 0), [tableData.columns]);

  // Horizontal virtualization: track which columns are visible in the horizontal viewport
  const [visibleCols, setVisibleCols] = useState({ start: 0, end: Math.max(0, tableData.columns.length - 1) });

  // Fast lookup: columnId -> column object and index
  const columnsIndexById = useMemo(() => {
    const m = new Map();
    tableData.columns.forEach((c, i) => m.set(c.columnId, i));
    return m;
  }, [tableData.columns]);

  // Prefix sums for column offsets
  const colStarts = useMemo(() => {
    const starts = new Array(tableData.columns.length);
    let acc = 0;
    for (let i = 0; i < tableData.columns.length; i++) {
      starts[i] = acc;
      acc += tableData.columns[i].width;
    }
    return starts;
  }, [tableData.columns]);

  const colEnds = useMemo(
    () => tableData.columns.map((c, i) => (colStarts[i] || 0) + c.width),
    [tableData.columns, colStarts]
  );

  // rAF throttle
  const rafRef = useRef(0);

  const recalcVisibleColumns = useCallback(() => {
    const el = tableRef.current;
    if (!el || !tableData.columns.length) return;
    const viewportLeft = el.scrollLeft;
    const viewportRight = viewportLeft + el.clientWidth;
    const bufferPx = 150; // render a little beyond viewport to reduce popping

    const n = tableData.columns.length;
    if (!n) return;

    // left bound: first index with colEnds[i] > viewportLeft - buffer
    let targetLeft = viewportLeft - bufferPx;
    let lo = 0,
      hi = n - 1,
      startIdx = n;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (colEnds[mid] > targetLeft) {
        startIdx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }

    // right bound: last index with colStarts[i] < viewportRight + buffer
    let targetRight = viewportRight + bufferPx;
    lo = 0;
    hi = n - 1;
    let firstAfter = n;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (colStarts[mid] >= targetRight) {
        firstAfter = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    let endIdx = Math.max(0, Math.min(n - 1, firstAfter - 1));

    if (startIdx > endIdx) {
      startIdx = Math.min(startIdx, n - 1);
      endIdx = startIdx;
    }

    setVisibleCols((prev) =>
      prev.start !== startIdx || prev.end !== endIdx ? { start: startIdx, end: endIdx } : prev
    );
  }, [tableData.columns.length, colStarts, colEnds]);

  useEffect(() => {
    // recalc on mount and when widths change
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => recalcVisibleColumns());
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [recalcVisibleColumns, gridTemplate, totalTableWidth]);

  useEffect(() => {
    const onResize = () => recalcVisibleColumns();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [recalcVisibleColumns]);

  // column resize handlers
  const onColResizeMouseMove = useCallback(
    (e) => {
      const r = resizingCol.current;
      if (!r) return;
      const delta = e.clientX - r.startX;
      const newWidth = Math.max(30, Math.round(r.startWidth + delta));
      setTableData((prev) => ({
        ...prev,
        columns: prev.columns.map((c) => (c.columnId === r.columnId ? { ...c, width: newWidth } : c)),
      }));
    },
    [setTableData]
  );

  const onColResizeMouseUp = useCallback(() => {
    resizingCol.current = null;
    window.removeEventListener("mousemove", onColResizeMouseMove);
    window.removeEventListener("mouseup", onColResizeMouseUp);
  }, [onColResizeMouseMove]);

  const startColResize = (e, col) => {
    e.preventDefault();
    resizingCol.current = { columnId: col.columnId, startX: e.clientX, startWidth: col.width };
    window.addEventListener("mousemove", onColResizeMouseMove);
    window.addEventListener("mouseup", onColResizeMouseUp);
  };

  // row-height resize handlers (global row height)
  const onRowResizeMouseMove = useCallback(
    (e) => {
      const r = resizingRowRef.current;
      if (!r) return;
      const delta = e.clientY - r.startY;
      const newHeight = Math.max(12, Math.round(r.startHeight + delta));
      setRowHeight(newHeight);
    },
    [setRowHeight]
  );

  const onRowResizeMouseUp = useCallback(() => {
    resizingRowRef.current = null;
    window.removeEventListener("mousemove", onRowResizeMouseMove);
    window.removeEventListener("mouseup", onRowResizeMouseUp);
  }, [onRowResizeMouseMove]);

  const startRowResize = (e) => {
    e.preventDefault();
    resizingRowRef.current = { startY: e.clientY, startHeight: rowHeight };
    window.addEventListener("mousemove", onRowResizeMouseMove);
    window.addEventListener("mouseup", onRowResizeMouseUp);
  };

  // no virtual list ref needed when rendering slices

  // When rowsPerPage or page change, clamp page and scroll virtual list to page start
  useEffect(() => {
    const total = typeof dataRef.current.length === "number" ? dataRef.current.length : 0;
    const pages = Math.max(1, Math.ceil(total / (rowsPerPage || 1)));
    const p = Math.min(Math.max(1, page), pages);
    setMaxPages(pages);
    if (p !== page) setPage(p);
  }, [rowsPerPage, page]);

  // Ensure pageMultiplier stays within allowed range when maxPages changes
  useEffect(() => {
    if (pageMultiplier > maxPages) {
      // set to largest allowed multiplier
      const last = allowedMultipliers[allowedMultipliers.length - 1] || 1;
      if (last !== pageMultiplier) setPageMultiplier(last);
    }
  }, [maxPages, allowedMultipliers, pageMultiplier]);

  // Wheel → Seitenweise blättern
  const handleTableOnWheel = (e) => {
    const delta = e.deltaY;
    if (e.altKey) {
      // Adjust multiplier with Shift + wheel; clamp to allowed range
      e.preventDefault();
      setPageMultiplier((curr) => {
        if (!allowedMultipliers.length) return 1;
        const idx = Math.max(0, allowedMultipliers.indexOf(curr));
        if (delta > 0) {
          // increase to next multiplier if possible
          return allowedMultipliers[Math.min(idx + 1, allowedMultipliers.length - 1)];
        } else {
          // decrease to previous multiplier if possible
          return allowedMultipliers[Math.max(idx - 1, 0)];
        }
      });
      return;
    }

    if (delta > 0) {
      setPage((p) => Math.min(maxPages, p + pageMultiplier));
    } else {
      setPage((p) => Math.max(1, p - pageMultiplier));
    }
  };

  const handleScroll = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => recalcVisibleColumns());
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div
        ref={tableRef}
        id="table-spreadsheet"
        className="flex flex-col flex-1 shadow shadow-gray-500 m-[1px] mt-auto rounded min-h-0 overflow-auto"
        onWheel={handleTableOnWheel}
        onScroll={handleScroll}
      >
        {/* inner width wrapper keeps header and rows exactly the same width */}
        <div style={{ width: `${totalTableWidth}px` }}>
          {/* header */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: gridTemplate,
              height: `${rowHeight}px`,
            }}
          >
            {tableData.columns.slice(visibleCols.start, visibleCols.end + 1).map((col) => (
              <div
                key={col.columnId}
                className="bg-gray-500 border border-gray-200 text-nowrap"
                style={{
                  fontWeight: "bold",
                  position: "relative",
                  gridColumn: String((columnsIndexById.get(col.columnId) ?? 0) + 1),
                }}
              >
                {col.label}
                {/* column resize handle */}
                <div
                  className="bg-amber-500/20 hover:bg-amber-500/50 rounded w-2 duration-200"
                  onMouseDown={(e) => startColResize(e, col)}
                  style={{
                    position: "absolute",
                    right: 0,
                    top: 0,
                    height: "100%",
                    cursor: "col-resize",
                    zIndex: 2,
                  }}
                />
              </div>
            ))}
          </div>

          {/* horizontal resizer to change global row height */}
          <div
            className="z-10 bg-amber-500/20 hover:bg-amber-500/50 border-gray-200 border-x min-h-[6px] cursor-row-resize"
            onMouseDown={startRowResize}
            title="Drag to resize row height"
          />

          {/* render only the current page slice to avoid DOM blowup */}
          {(() => {
            const total = typeof dataRef.current.length === "number" ? dataRef.current.length : 0;
            const start = (page - 1) * (rowsPerPage || 1);
            const end = Math.min(total, start + (rowsPerPage || 1));
            const rows = [];
            for (let i = start; i < end; i++) {
              const row =
                (dataRef.current && typeof dataRef.current.getRow === "function" ? dataRef.current.getRow(i) : []) ||
                [];
              rows.push(
                <div
                  key={i}
                  style={{ display: "grid", gridTemplateColumns: gridTemplate, height: `${rowHeight}px` }}
                  className="table-row flex-nowrap text-nowrap whitespace-nowrap"
                >
                  {row
                    .filter((cell) => {
                      const idx = columnsIndexById.get(cell.columnId);
                      return idx !== undefined && idx >= visibleCols.start && idx <= visibleCols.end;
                    })
                    .map((cell) => (
                      <div
                        key={cell.columnId}
                        className="table-cell border border-gray-200"
                        style={{
                          overflow: "hidden",
                          gridColumn: String((columnsIndexById.get(cell.columnId) ?? 0) + 1),
                        }}
                      >
                        {cell.content}
                      </div>
                    ))}
                </div>
              );
            }
            return rows;
          })()}
        </div>
      </div>

      <div className="flex flex-row justify-between items-center shadow shadow-gray-500 m-[1px] mt-auto py-[1px] rounded">
        <div className="flex flex-row gap-2">
          <div className="flex items-center text-sm">
            Seite: {page.toString().padStart(maxPages.toString().length, "0")} / {maxPages.toString().padStart(2, "0")}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - pageMultiplier))}
              disabled={page <= 1}
              className={`btn-sm ${page <= 1 ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              Zurück
            </button>
            <button
              onClick={() => setPage((p) => Math.min(maxPages, p + pageMultiplier))}
              disabled={page >= maxPages}
              className={`btn-sm ${page >= maxPages ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              Vor
            </button>
          </div>
          <div className="flex p-1">
            {allowedMultipliers.map((m) => (
              <button
                key={m}
                className={`btn-sm ${pageMultiplier === m ? "active green" : ""}`}
                onClick={() => setPageMultiplier(m)}
                title={`Seiten in Schritten von ${m}`}
              >
                x{m}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="flex items-center gap-1 ml-2 text-sm">
            Zeilen/Seite:
            <select
              value={selectedRowsPerPage}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedRowsPerPage(val);
                setPage(1);
              }}
              className="bg-amber-200 ml-1 px-1 border rounded"
            >
              <option value="auto">Auto ({maxRows})</option>
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
          </label>
        </div>

        <div>
          Daten: von{" "}
          {Math.max(1, (page - 1) * rowsPerPage + 1)
            .toString()
            .padStart(Math.min(dataRef.current.length, page * rowsPerPage).toString().length, "0")}{" "}
          bis {Math.min(dataRef.current.length, page * rowsPerPage)}
        </div>
      </div>
    </div>
  );
}

export default TableSpreadsheet;
