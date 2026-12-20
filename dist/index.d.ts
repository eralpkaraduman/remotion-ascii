import { CompositionProps } from "remotion";
import { z } from "zod";
/**
 * A <Composition> drawn as ASCII. Studio shows an "ascii" checkbox in its props panel to turn the ASCII off.
 * Use it as <Ascii.Composition> (import * as Ascii from "remotion-ascii"), with defaultProps written inline,
 * so Studio can save prop changes. A schema you pass is extended with the checkbox.
 */
export declare const Composition: <S extends z.ZodObject>({ component: C, schema, defaultProps, ...rest }: Omit<CompositionProps<S, z.infer<S>>, "lazyComponent" | "component" | "schema" | "defaultProps"> & {
    component: React.ComponentType<z.infer<S>>;
    schema?: S;
    defaultProps: z.infer<S> & {
        ascii?: boolean;
    };
}) => import("react").JSX.Element;
