import { Button, Container, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'

export default function HomePage() {
  return (
    <Container maxWidth="sm" sx={{ textAlign: 'center', mt: 8 }}>
      <Typography variant="h4" gutterBottom>
        Главная
      </Typography>
      <Button variant="contained" component={RouterLink} to="/research">
        Перейти к Research
      </Button>
    </Container>
  )
}
