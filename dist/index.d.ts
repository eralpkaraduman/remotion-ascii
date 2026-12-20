import { CompositionProps } from "remotion";
import { z } from "zod";
/**
 * A <Composition> drawn as ASCII. Studio shows an "ascii" checkbox in its props panel to turn the ASCII off.
 * Takes the same props as <Composition>. A schema you pass is extended with the checkbox.
 */
export declare const AsciiComposition: <S extends z.ZodObject>({ component: C, schema, defaultProps, ...rest }: Omit<CompositionProps<S, z.infer<S>>, "lazyComponent" | "component" | "schema" | "defaultProps"> & {
    component: React.ComponentType<z.infer<S>>;
    schema?: S;
    defaultProps?: z.infer<S>;
}) => import("react").JSX.Element;
