import { Button, Container, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';

export default function HomePage() {
  return (
    <Container maxWidth="sm" sx={{ textAlign: 'center', mt: 8 }}>
      <Stack spacing={2} sx={{ alignItems: 'center' }}>
        <Typography variant="h4">Главная</Typography>
        <Button variant="contained" component={RouterLink} to="/research">
          Перейти к Research
        </Button>
      </Stack>
    </Container>
  );
}
