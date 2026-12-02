import { describe, expect, test } from 'vitest';
import { mergePositionsAndIndices } from '../blocks';

describe('mergePositionsAndIndices', () => {
    test('merges shared positions, including the first position (merged index 0)', () => {
        // two triangles sharing the edge (0,0,0)-(1,0,1), in separate meshes
        const a = { positions: [0, 0, 0, 1, 0, 0, 1, 0, 1], indices: [0, 1, 2] };
        const b = { positions: [0, 0, 0, 1, 0, 1, 0, 0, 1], indices: [0, 1, 2] };

        const [positions, indices] = mergePositionsAndIndices([a, b]);

        expect(positions).toEqual([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1]);
        expect(indices).toEqual([0, 1, 2, 0, 2, 3]);
    });
});
