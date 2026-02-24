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
    fontFamily: '"Courier New", Courier, monospace',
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
