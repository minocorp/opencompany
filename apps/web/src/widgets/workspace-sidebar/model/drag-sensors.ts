import { PointerSensor, useSensor, useSensors } from '@dnd-kit/core';

export const useDragSensors = () =>
  useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
