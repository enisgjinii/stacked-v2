import { ThemeProvider } from '@mui/material/styles';
import { MaterialConfigurator } from './components/MaterialConfigurator';
import { configuratorTheme } from './configuratorTheme';

function App() {
  return (
    <ThemeProvider theme={configuratorTheme}>
      <MaterialConfigurator />
    </ThemeProvider>
  );
}

export default App;
