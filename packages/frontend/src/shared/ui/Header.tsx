import { AppBar, Toolbar, Typography, Button, IconButton } from "@mui/material";
import { useNavigate, useLocation } from "react-router-dom";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import { useColorMode } from "@/app/ThemeContext";

export default function Header() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { mode, toggleColorMode } = useColorMode();
  const isHome = pathname === "/";

  return (
    <AppBar position="sticky" elevation={1} color="default">
      <Toolbar>
        <Typography variant="h6" sx={{ flexGrow: 1 }}>
          Synthetic A/B Tester
        </Typography>
        <IconButton
          onClick={toggleColorMode}
          color="inherit"
          aria-label="Переключить тему"
        >
          {mode === "dark" ? <LightModeIcon /> : <DarkModeIcon />}
        </IconButton>
        {!isHome && (
          <Button onClick={() => navigate("/")} endIcon={<ArrowForwardIcon />}>
            На главную
          </Button>
        )}
      </Toolbar>
    </AppBar>
  );
}
