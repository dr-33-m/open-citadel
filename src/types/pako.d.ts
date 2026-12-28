/** The part of pako (JSZip's own inflater) the app calls directly. */
declare module 'pako' {
  export class Inflate {
    constructor(options: { raw?: boolean; chunkSize?: number });
    /** Called with each piece as it is made. */
    onData: (piece: Uint8Array) => void;
    /** False when the data is damaged, or is over. */
    push(data: Uint8Array, last: boolean): boolean;
    readonly err: number;
    readonly msg: string;
  }
}
