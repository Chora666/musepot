import {api} from "./api";
import {createActionClient} from "@hatch/space-sdk/client";
import type {Actions} from "../../server/src/actions";
import {createApp} from "./workbench.mjs";
import "./workbench.css";

export const App=createApp({
  musepot(input,signal){
    if(!signal)return api.musepot(input);
    // Let the SDK retain its endpoint, call ID and authentication retry rules.
    return createActionClient<typeof Actions>({
      // Forward host extensions such as Bun's fetch.preconnect unchanged.
      fetch:new Proxy(globalThis.fetch,{
        apply(request,_receiver,[url,init]){
          return Reflect.apply(request,globalThis,[url,{...init,signal}]);
        }
      })
    }).musepot(input);
  }
});
export default App;
