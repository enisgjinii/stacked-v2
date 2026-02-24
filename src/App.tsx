import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MaterialConfigurator } from './components/MaterialConfigurator';

// Mirror the Shopify theme exactly:
// H1/H2 → PPPangramSans-Medium (loaded as 'Title')
// H3-H6 + body + all UI → SpaceMono-Regular (loaded as 'SpaceMono')
// Colors: background #ffffff · foreground #333333
const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#333333' },
    secondary: { main: '#333333' },
    background: { default: '#f2f2f2', paper: '#ffffff' },
    text: { primary: '#333333', secondary: '#666666' },
  },
  typography: {
    fontFamily: '"SpaceMono", "Courier New", monospace',
    h1: { fontFamily: '"Title", sans-serif', fontWeight: 400 },
    h2: { fontFamily: '"Title", sans-serif', fontWeight: 400 },
    h3: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    h4: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    h5: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    h6: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    body1: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    body2: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    caption: { fontFamily: '"SpaceMono", monospace', fontWeight: 400 },
    subtitle1: { fontFamily: '"SpaceMono", monospace' },
    subtitle2: { fontFamily: '"SpaceMono", monospace' },
    button: {
      fontFamily: '"SpaceMono", monospace',
      textTransform: 'none',
      fontWeight: 400,
      letterSpacing: 0,
    },
  },
  shape: { borderRadius: 4 },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          fontFamily: '"SpaceMono", monospace',
          textTransform: 'none',
          boxShadow: 'none',
          '&:hover': { boxShadow: 'none' },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontFamily: '"SpaceMono", monospace' },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: { fontFamily: '"SpaceMono", monospace' },
      },
    },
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
