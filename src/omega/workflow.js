export function buildNightShiftWorkflow({ omega, steps, logger }) {
  const { defineWorkflow, inputStep, toolStep, outputStep, workflowEdge, tool } = omega.core;
  const hasBuilders = [defineWorkflow, inputStep, toolStep, outputStep, workflowEdge, tool]
    .every((fn) => typeof fn === 'function');

  if (!hasBuilders) {
    logger.warn('Omega workflow builders unavailable; executing durable linear plan directly', {}, 'omega');
    return { nativeGraph: false, name: 'night-shift-maintenance', stepIds: steps.map((s) => s.id) };
  }

  try {
    const workflowSteps = [inputStep()];
    const edges = [];
    let prevId = 'input';

    for (const step of steps) {
      const toolName = step.id.replace(/[^A-Za-z0-9_]/g, '_');
      const nodeTool = tool({
        name: toolName,
        description: step.title,
        inputSchema: { stepId: 'string' },
        execute: ({ stepId }) => ({ ok: true, stepId, pkg: step.pkg })
      });
      workflowSteps.push(toolStep(step.id, nodeTool));
      edges.push(workflowEdge(prevId, step.id));
      prevId = step.id;
    }

    workflowSteps.push(outputStep('done'));
    edges.push(workflowEdge(prevId, 'done'));

    const graph = defineWorkflow({
      name: 'night-shift-maintenance',
      outputNodeId: 'done',
      steps: workflowSteps,
      edges
    });

    logger.info(`Registered Omega workflow graph (${steps.length} steps)`, {}, 'omega');
    return { nativeGraph: true, name: 'night-shift-maintenance', graph, stepIds: steps.map((s) => s.id) };
  } catch (err) {
    logger.warn(`Omega defineWorkflow fallback (${err.message}); continuing with atomic runner`, {}, 'omega');
    return { nativeGraph: false, name: 'night-shift-maintenance', stepIds: steps.map((s) => s.id) };
  }
}
