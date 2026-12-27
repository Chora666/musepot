import type {ActionsModule} from "@hatch/space-sdk";
import {mediaInbox,mediaReference,privateRpc} from "./adapter";

export const Actions={musepot:privateRpc(false,true),returnmedia:mediaInbox,readreference:mediaReference} satisfies ActionsModule;
