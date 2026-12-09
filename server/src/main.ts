import { createApp } from './app';
import { getEnv } from './config/env';

const { PORT } = getEnv();

createApp().listen(PORT, () => {
  console.log(`API escuchando en http://localhost:${PORT}/api/v1`);
});
