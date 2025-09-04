import React from "react";
import TableSpreadsheet from "../TableSpreadsheet/TableSpreadsheet";

function Sites() {
  const [activeSite, setActiveSite] = React.useState("home");
  const data = {
    length: 10000000,
    getRow: (index) =>
      Array(300)
        .fill(null)
        .map((__, cidx) => ({
          rowId: index,
          columnId: cidx + 1,
          content: `Cell ${cidx + 1}-${index + 1}`,
        })),
  };
  return (
    <>
      <nav>
        <button onClick={() => setActiveSite("home")}>Home</button>
        <button onClick={() => setActiveSite("tables")}>Tabelle</button>
      </nav>
      <main>
        {activeSite === "home" && <h1>Home</h1>}
        {activeSite === "tables" && <TableSpreadsheet data={data} />}
      </main>
      <footer>footer</footer>
    </>
  );
}

export default Sites;
