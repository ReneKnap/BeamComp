// Stands in for the runtime's virtual `bng:scss-compiler`. BeamComp's Vue apps use plain CSS (ADR-0068): SCSS
// would add a compile stage and the `@/styles/...` partials as one more game touchpoint, so it is refused here
// rather than compiled with a sass version that may differ from the one inside the game's runtime.js.

export const sass = null;

export function createScss() {
    return {
        compileScss(_text, filePath) {
            return Promise.reject(new Error(`SCSS is not part of the BeamComp UI pattern (ADR-0068): ${filePath}`));
        },
    };
}
