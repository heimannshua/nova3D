export type CorrectionDependency = Readonly<{
  prerequisiteId: string;
  dependentId: string;
}>;

export type CorrectionDependencyClosureResult =
  | Readonly<{status: 'valid'; featureIds: string[]}>
  | Readonly<{
      status: 'invalid';
      reason: 'missing_root' | 'missing_node' | 'cycle';
    }>;

export function correctionDependencyClosure(input: Readonly<{
  featureIds: readonly string[];
  dependencies: readonly CorrectionDependency[];
  roots: readonly string[];
}>): CorrectionDependencyClosureResult {
  const featureIds = new Set(input.featureIds);
  if (input.roots.some((root) => !featureIds.has(root))) {
    return {status: 'invalid', reason: 'missing_root'};
  }

  const dependents = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  for (const featureId of featureIds) {
    dependents.set(featureId, new Set());
    indegree.set(featureId, 0);
  }

  for (const {prerequisiteId, dependentId} of input.dependencies) {
    if (!featureIds.has(prerequisiteId) || !featureIds.has(dependentId)) {
      return {status: 'invalid', reason: 'missing_node'};
    }

    const neighbors = dependents.get(prerequisiteId);
    if (!neighbors?.has(dependentId)) {
      neighbors?.add(dependentId);
      indegree.set(dependentId, (indegree.get(dependentId) ?? 0) + 1);
    }
  }

  const ready: string[] = [];
  for (const [featureId, count] of indegree) {
    if (count === 0) ready.push(featureId);
  }

  let visited = 0;
  for (let cursor = 0; cursor < ready.length; cursor += 1) {
    const prerequisiteId = ready[cursor];
    visited += 1;
    for (const dependentId of dependents.get(prerequisiteId) ?? []) {
      const count = (indegree.get(dependentId) ?? 0) - 1;
      indegree.set(dependentId, count);
      if (count === 0) ready.push(dependentId);
    }
  }
  if (visited !== featureIds.size) {
    return {status: 'invalid', reason: 'cycle'};
  }

  const affected = new Set(input.roots);
  const pending = [...affected];
  for (let cursor = 0; cursor < pending.length; cursor += 1) {
    for (const dependentId of dependents.get(pending[cursor]) ?? []) {
      if (!affected.has(dependentId)) {
        affected.add(dependentId);
        pending.push(dependentId);
      }
    }
  }

  return {status: 'valid', featureIds: [...affected].sort()};
}
