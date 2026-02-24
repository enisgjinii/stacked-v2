import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MaterialConfigurator } from './components/MaterialConfigurator';

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#333333',
    },
    background: {
      default: '#ffffff',
      paper: '#ffffff',
    },
    text: {
      primary: '#333333',
      secondary: '#666666',
    },
  },
  typography: {
    fontFamily: '"SpaceMono", monospace',
    h1: {
      fontFamily: '"Title", sans-serif',
      fontWeight: 400,
    },
    h2: {
      fontFamily: '"Text", sans-serif',
      fontWeight: 400,
    },
    h3: {
      fontFamily: '"SpaceMono", monospace',
      fontWeight: 400,
    },
    h4: {
      fontFamily: '"SpaceMono", monospace',
      fontWeight: 400,
    },
    h5: {
      fontFamily: '"SpaceMono", monospace',
      fontWeight: 400,
    },
    h6: {
      fontFamily: '"SpaceMono", monospace',
      fontWeight: 400,
    },
    body1: {
      fontFamily: '"SpaceMono", monospace',
      fontWeight: 400,
    },
    body2: {
      fontFamily: '"SpaceMono", monospace',
      fontWeight: 400,
    },
    button: {
      textTransform: 'none',
      fontWeight: 700,
      letterSpacing: 0.3,
    },
  },
  shape: {
    borderRadius: 6,
  },
});

function App() {
  return (
    <ThemeProvider theme={theme}>
      <MaterialConfigurator />
    </ThemeProvider>
  );
}

export default App;
