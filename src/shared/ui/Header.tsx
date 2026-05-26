import { AppBar, Toolbar, Typography, Button } from "@mui/material";
import { useNavigate, useLocation } from "react-router-dom";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";

export default function Header() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isHome = pathname === "/";

  return (
    <AppBar
      position="sticky"
      elevation={1}
      sx={{ bgcolor: "#a9b3c1", color: "#3d4755" }}
    >
      <Toolbar>
        <Typography variant="h6" sx={{ flexGrow: 1 }}>
          Synthetic A/B Tester
        </Typography>
        {!isHome && (
          <Button
            onClick={() => navigate("/")}
            endIcon={<ArrowForwardIcon />}
            sx={{ color: "#3d4755" }}
          >
            На главную
          </Button>
        )}
      </Toolbar>
    </AppBar>
  );
}
