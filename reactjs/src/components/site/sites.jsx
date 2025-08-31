import React from "react";
import TableSpreadsheet from "../TableSpreadsheet/TableSpreadsheet";

function Sites() {
  const [activeSite, setActiveSite] = React.useState("home");
  return (
    <>
      <nav>
        <button onClick={() => setActiveSite("home")}>Home</button>
        <button onClick={() => setActiveSite("tables")}>Tables</button>
      </nav>
      <main>
        {activeSite === "home" && <h1>Home</h1>}
        {activeSite === "tables" && <TableSpreadsheet></TableSpreadsheet>}
      </main>
      <footer>footer</footer>
    </>
  );
}

export default Sites;
