import Installed from "./Installed";
import {api} from "./api";
import {makeLab} from "./acceptance.mjs";
import "./acceptance.css";

export const App=makeLab(api,Installed);
export default App;
