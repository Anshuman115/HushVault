import { View } from 'react-native';

// react-native-svg ships native Fabric modules in its shared package. The web
// target never renders those modules, but Vite still resolves their import.
export default function codegenNativeComponent() {
  return View;
}
