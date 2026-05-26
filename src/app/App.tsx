import { CssBaseline } from '@mui/material';
import { Routes, Route } from 'react-router-dom';
import { HomePage } from '@/pages/home';
import { ResearchPage } from '@/pages/research';

function App() {
  return (
    <>
      <CssBaseline />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/research" element={<ResearchPage />} />
      </Routes>
    </>
  );
}

export default App;
