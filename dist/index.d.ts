import { z } from "zod";
/** Schema for the "ascii" checkbox in Studio's props panel. Extend your own with it: mySchema.extend(asciiSchema.shape). */
export declare const asciiSchema: z.ZodObject<{
    ascii: z.ZodBoolean;
}, z.core.$strip>;
/** Wraps a scene component so it is drawn as ASCII while its "ascii" prop is true. Returns the same wrapper per component. */
export declare const ascii: <P extends object>(C: React.ComponentType<P>) => React.FC<P & {
    ascii: boolean;
}>;
