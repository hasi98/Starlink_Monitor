/// <reference types="vite/client" />
import { StarlinkAPI } from './types/starlink';

declare global {
  interface Window {
    starlinkAPI: StarlinkAPI;
  }
}
