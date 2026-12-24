// Type-only guard for the generated client boundary. Real SDK checking still runs in Muse.
import type {makeLab} from "./acceptance.mjs";
type API=Parameters<typeof makeLab>[0];
type Expected={
  suiteBegin:{phrase:string};
  suiteChunk:{session:string;id:string;index:number;data:string};
  runSuite:{session:string;phrase:string};
  suiteRead:{kind:"state"|"B01";index:number};
  suiteExport:{index:number};
  audit:Record<string,never>;
};
type Inputs={ [K in keyof Expected]:Parameters<API[K]>[0] };
type Assert<T extends true>=T;
export type Contract=Assert<Inputs extends Expected ? Expected extends Inputs ? true : false : false>;
