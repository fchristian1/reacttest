import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import useHeightObserver from "../../hooks/useHeightObserver";
import * as ReactWindow from "react-window";

function TableSpreadsheet(props) {
  const tableRef = useRef(null);
  const tableHeight = useHeightObserver(tableRef, props && props.onHeightChange);
  const rowHeight = 24;
  let maxRows = Math.max(0, Math.floor(tableHeight / rowHeight) - 2);
  if (maxRows < 1) maxRows = 1;

  const [page, setPage] = useState(1);
  const [selectedRowsPerPage, setSelectedRowsPerPage] = useState("auto");
  const rowsPerPage = selectedRowsPerPage === "auto" ? maxRows : Number(selectedRowsPerPage);
  const [maxPages, setMaxPages] = useState(1);

  // lazy data provider to avoid materializing big arrays in memory
  const dataRef = useRef({
    length: 100000,
    getRow: (index) =>
      Array(20)
        .fill(null)
        .map((__, cidx) => ({
          rowId: index,
          columnId: cidx + 1,
          content: `Cell ${cidx + 1}-${index + 1}`,
        })),
  });

  const [tableData] = useState({
    rows: [],
    columns: Array(20)
      .fill(null)
      .map((_, index) => ({
        columnId: index + 1,
        label: `Column ${index + 1}`,
        width: 100,
      })),
  });

  // O(1) Spaltenzugriff
  const columnsById = useMemo(() => {
    const m = new Map();
    for (const c of tableData.columns) m.set(c.columnId, c);
    return m;
  }, [tableData.columns]);

  // pick a compatible List component from react-window exports
  const ListComp =
    ReactWindow.FixedSizeList || ReactWindow.default || ReactWindow.VariableSizeList || ReactWindow.List || ReactWindow;
  const listRef = useRef(null);

  // When rowsPerPage or page change, clamp page and scroll virtual list to page start
  useEffect(() => {
    const total = dataRef.current.length;
    const pages = Math.max(1, Math.ceil(total / rowsPerPage));
    const p = Math.min(Math.max(1, page), pages);
    setMaxPages(pages);
    if (p !== page) setPage(p);
    const start = (p - 1) * rowsPerPage;
    if (listRef.current && typeof listRef.current.scrollToItem === "function") {
      listRef.current.scrollToItem(start, "start");
    }
  }, [rowsPerPage, page]);

  // Wheel → Seitenweise blättern
  const handleTableOnWheel = (e) => {
    const delta = e.deltaY;
    if (delta > 0) {
      setPage((p) => Math.min(maxPages, p + 1));
    } else {
      setPage((p) => Math.max(1, p - 1));
    }
  };

  // Virtueller Zeilenrenderer (memoisiert)
  const Row = useCallback(
    ({ index, style }) => {
      const row = dataRef.current.getRow(index);
      return (
        <div
          key={index}
          style={{ ...style, display: "flex", height: `${rowHeight}px` }}
          className="table-row text-nowrap"
        >
          {row.map((cell) => {
            const col = columnsById.get(cell.columnId);
            return (
              <div key={cell.columnId} style={{ width: col?.width, overflow: "hidden" }}>
                {cell.content}
              </div>
            );
          })}
        </div>
      );
    },
    [columnsById]
  );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div
        ref={tableRef}
        id="table-spreadsheet"
        className="flex flex-col flex-1 shadow shadow-gray-500 m-[1px] mt-auto rounded min-h-0 overflow-auto"
        onWheel={handleTableOnWheel}
      >
        {/* header */}
        <div style={{ display: "flex", height: `${rowHeight}px` }}>
          {tableData.columns.map((col) => (
            <div key={col.columnId} className="text-nowrap" style={{ fontWeight: "bold", width: col.width }}>
              {col.label}
            </div>
          ))}
        </div>

        {/* virtualized rows (fallback to simple slice if react-window is unavailable) */}
        {ReactWindow && ReactWindow.FixedSizeList ? (
          <ListComp
            height={Math.max(100, tableHeight)}
            itemCount={dataRef.current.length}
            itemSize={rowHeight}
            width={tableData.columns.reduce((s, c) => s + c.width, 0)}
            ref={listRef}
            itemKey={(index) => index}
            overscanCount={3}
          >
            {Row}
          </ListComp>
        ) : (
          // safe fallback: render only the current page slice to avoid DOM blowup
          <div>
            {(() => {
              const total = dataRef.current.length;
              const start = (page - 1) * rowsPerPage;
              const end = Math.min(total, start + rowsPerPage);
              const rows = [];
              for (let i = start; i < end; i++) {
                const row = dataRef.current.getRow(i);
                rows.push(
                  <div key={i} style={{ display: "flex", height: `${rowHeight}px` }} className="table-row text-nowrap">
                    {row.map((cell) => {
                      const col = columnsById.get(cell.columnId);
                      return (
                        <div key={cell.columnId} style={{ width: col?.width, overflow: "hidden" }}>
                          {cell.content}
                        </div>
                      );
                    })}
                  </div>
                );
              }
              return rows;
            })()}
          </div>
        )}
      </div>

      <div className="flex flex-row justify-between items-center shadow shadow-gray-500 m-[1px] mt-auto py-[1px] rounded">
        <div className="flex flex-row gap-2">
          <div>
            Page: {page}/{maxPages}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className={`bg-amber-200 px-2 border-2 hover:border-amber-500 border-transparent rounded cursor-pointer ${
                page <= 1 ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              Zurück
            </button>
            <button
              onClick={() => setPage((p) => Math.min(maxPages, p + 1))}
              disabled={page >= maxPages}
              className={`bg-amber-200 px-2 border-2 hover:border-amber-500 border-transparent rounded cursor-pointer ${
                page >= maxPages ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              Vor
            </button>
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
          Data: from {Math.max(1, (page - 1) * rowsPerPage + 1)} to{" "}
          {Math.min(dataRef.current.length, page * rowsPerPage)}
        </div>
      </div>
    </div>
  );
}

export default TableSpreadsheet;
