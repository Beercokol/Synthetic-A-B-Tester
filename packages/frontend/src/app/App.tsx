import { CssBaseline } from "@mui/material";
import { Routes, Route } from "react-router-dom";
import { HomePage } from "@/pages/home";
import { ResearchPage } from "@/pages/research";
import { Header } from "@/shared/ui";

function App() {
  return (
    <>
      <CssBaseline />
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/research" element={<ResearchPage />} />
      </Routes>
    </>
  );
}

export default App;
