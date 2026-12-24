import type {ActionsModule} from "@hatch/space-sdk";
import {privateRpc} from "./adapter";

export const Actions={musepot:privateRpc(false,true)} satisfies ActionsModule;
