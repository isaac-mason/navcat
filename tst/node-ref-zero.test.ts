import type { Vec3 } from 'math';
import { mulberry32 } from 'math/random';
import { beforeAll, describe, expect, test } from 'vitest';
import { crowd, generateTiledNavMesh, type TiledNavMeshOptions } from '../blocks';
import {
    createFindNearestPolyResult,
    DEFAULT_QUERY_FILTER,
    findLocalNeighbourhood,
    findNearestPoly,
    findRandomPoint,
    findRandomPointAroundCircle,
    getPolyWallSegments,
    INVALID_NODE_REF,
    type NavMesh,
} from '../src';

// The first poly of the first tile added gets node index 0 and sequence 0, so its ref is 0.
// Ref 0 is a valid ref and must not be treated as "no ref" (https://github.com/isaac-mason/navcat/issues/61).

// a flat 8m x 1m strip in two 4m tiles, one poly per tile: ref 0 (x 0-4) and ref 2 (x 4-8)
const options: TiledNavMeshOptions = {
    cellSize: 0.1,
    cellHeight: 0.1,
    tileSizeVoxels: 40,
    tileSizeWorld: 4,
    walkableRadiusVoxels: 2,
    walkableRadiusWorld: 0.2,
    walkableClimbVoxels: 4,
    walkableClimbWorld: 0.4,
    walkableHeightVoxels: 20,
    walkableHeightWorld: 2,
    walkableSlopeAngleDegrees: 45,
    borderSize: 5,
    minRegionArea: 8,
    mergeRegionArea: 20,
    maxSimplificationError: 1.3,
    maxEdgeLength: 0,
    maxVerticesPerPoly: 6,
    detailSampleDistance: 6,
    detailSampleMaxError: 1,
};

const REF_0 = 0;
const REF_TILE_1 = 2;

// the portal between the two tiles, as a 2D segment
const isTileBorderSegment = (verts: number[], k: number) =>
    Math.abs(verts[k] - 4) < 1e-3 && Math.abs(verts[k + 3] - 4) < 1e-3 && Math.abs(verts[k + 2] - verts[k + 5]) > 0.1;

describe('node ref 0', () => {
    let navMesh: NavMesh;

    beforeAll(() => {
        const positions = [0, 0, 0, 8, 0, 0, 8, 0, 1, 0, 0, 1];
        const indices = [0, 2, 1, 0, 3, 2];
        navMesh = generateTiledNavMesh({ positions, indices }, options).navMesh;
    });

    test('the first poly of the first tile has ref 0 and links with its neighbour', () => {
        expect(navMesh.nodes[0].ref).toBe(REF_0);
        expect(navMesh.nodes[0].links.map((i) => navMesh.links[i].toNodeRef)).toEqual([REF_TILE_1]);
        expect(navMesh.nodes[1].links.map((i) => navMesh.links[i].toNodeRef)).toEqual([REF_0]);
    });

    test('getPolyWallSegments does not report a tile border portal to ref 0 as a wall', () => {
        const walls = getPolyWallSegments(navMesh, REF_TILE_1, DEFAULT_QUERY_FILTER, false);
        for (let k = 0; k < walls.segmentVerts.length; k += 6) {
            expect(isTileBorderSegment(walls.segmentVerts, k)).toBe(false);
        }

        const withPortals = getPolyWallSegments(navMesh, REF_TILE_1, DEFAULT_QUERY_FILTER, true);
        const portalRefs = withPortals.segmentRefs.filter((_, i) => isTileBorderSegment(withPortals.segmentVerts, i * 6));
        expect(portalRefs).toEqual([REF_0]);
    });

    test('findLocalNeighbourhood includes ref 0', () => {
        const result = findLocalNeighbourhood(navMesh, REF_TILE_1, [4.5, 0, 0.5], 3, DEFAULT_QUERY_FILTER);
        expect(result.nodeRefs).toContain(REF_0);
    });

    test('findRandomPoint can pick ref 0', () => {
        const state = mulberry32.create(1234);
        const rand = () => mulberry32.sample(state);

        let hitRef0 = false;
        for (let i = 0; i < 100; i++) {
            const result = findRandomPoint(navMesh, DEFAULT_QUERY_FILTER, rand);
            expect(result.success).toBe(true);
            if (result.nodeRef === REF_0) hitRef0 = true;
        }
        expect(hitRef0).toBe(true);
    });

    test('findRandomPointAroundCircle can pick ref 0', () => {
        const state = mulberry32.create(1234);
        const rand = () => mulberry32.sample(state);

        let hitRef0 = false;
        for (let i = 0; i < 100; i++) {
            const result = findRandomPointAroundCircle(navMesh, REF_TILE_1, [4.5, 0, 0.5], 3, DEFAULT_QUERY_FILTER, rand);
            expect(result.success).toBe(true);
            if (result.nodeRef === REF_0) hitRef0 = true;
        }
        expect(hitRef0).toBe(true);
    });

    test('a failed findNearestPoly does not return ref 0', () => {
        const result = findNearestPoly(createFindNearestPolyResult(), navMesh, [100, 0, 100], [1, 1, 1], DEFAULT_QUERY_FILTER);
        expect(result.success).toBe(false);
        expect(result.nodeRef).toBe(INVALID_NODE_REF);
    });

    test.each([
        ['into ref 0', [7.5, 0, 0.5], [0.5, 0, 0.5]],
        ['out of ref 0', [0.5, 0, 0.5], [7.5, 0, 0.5]],
    ] as [string, Vec3, Vec3][])('a crowd agent crosses the tile border %s', (_, from, to) => {
        const c = crowd.create(0.2);
        const agentId = crowd.addAgent(c, navMesh, [...from] as Vec3, {
            radius: 0.2,
            height: 1.7,
            maxAcceleration: 8,
            maxSpeed: 3,
            collisionQueryRange: 2.5,
            separationWeight: 2,
            updateFlags: 31,
            queryFilter: DEFAULT_QUERY_FILTER,
        });

        const target = findNearestPoly(createFindNearestPolyResult(), navMesh, to, [1, 1, 1], DEFAULT_QUERY_FILTER);
        crowd.requestMoveTarget(c, agentId, target.nodeRef, target.position);

        for (let i = 0; i < 100; i++) {
            crowd.update(c, navMesh, 0.1);
        }

        const p = c.agents[agentId].position;
        expect(Math.hypot(p[0] - to[0], p[2] - to[2])).toBeLessThan(0.3);
    });
});
