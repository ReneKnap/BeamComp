// The parts list of the track editor (ADR-0069 amendment 2026-12-22): pure reading of what GE sends once per map in
// BeamCompTrackParts, {map, categories: [{name, files}], count}. A shape goes by its file, its name is the file's.
import { asArray } from '../BeamCompShared/lists.js';

// How many rows the list shows at once, and how many more each press on Show more adds. A map has thousands of shapes.
export const PAGE_SIZE = 100;

export const EMPTY_LIST = { map: null, categories: [], count: 0 };

// The payload with every Lua list made a list (an empty one arrives as {}).
export function readPartList(payload) {
    const categories = asArray(payload && payload.categories).map(category => ({
        name: String(category.name), files: asArray(category.files),
    }));
    return { map: (payload && payload.map) || null, categories, count: Number(payload && payload.count) || 0 };
}

// A shape's name: its file name without folder and extension (race/trackparts.lua shape_name).
export function shapeName(file) {
    return String(file).split('/').pop().replace(/\.[^.]+$/, '');
}

// Every file whose path holds all words of `text`, in any order and case, in the order of the categories: a folder's
// name finds what is in it.
export function searchFiles(categories, text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return categories.flatMap(category => category.files.filter(file => {
        const path = file.toLowerCase();
        return words.every(word => path.includes(word));
    }));
}
