import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MaterialConfigurator } from './components/MaterialConfigurator';

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#1976d2',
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
