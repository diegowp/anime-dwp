import React from 'react';
import { Composition } from 'remotion';
import './fonts.css';
import { DEFAULT_PLUMBING_PROJECT } from '../shared/defaultProject';
import { computeTimeline } from '../shared/timeline';
import { DidacticVideo } from './DidacticVideo';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="DidacticVerticalVideo"
      component={DidacticVideo}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={computeTimeline(DEFAULT_PLUMBING_PROJECT).totalDurationFrames}
      defaultProps={{
        project: DEFAULT_PLUMBING_PROJECT,
        mediaBaseUrl: '',
      }}
      calculateMetadata={({ props }) => {
        const timeline = computeTimeline(props.project);
        return {
          durationInFrames: timeline.totalDurationFrames,
          fps: props.project.meta.fps || 30,
          width: props.project.meta.width || 1080,
          height: props.project.meta.height || 1920,
        };
      }}
    />
  );
};
