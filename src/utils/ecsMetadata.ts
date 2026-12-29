// ECS Metadata Helper
// Captures AWS ECS task and container metadata for CloudWatch correlation

interface ECSMetadata {
  ecs_task_id?: string;
  ecs_task_arn?: string;
  ecs_cluster?: string;
  ecs_service?: string;
  aws_region?: string;
}

/**
 * Get ECS metadata from environment variables
 */
export function getECSMetadataSync(): ECSMetadata {
  return {
    aws_region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION,
    ecs_cluster: process.env.ECS_CLUSTER,
    ecs_service: process.env.ECS_SERVICE_NAME,
    ecs_task_id: process.env.ECS_TASK_ID,
    ecs_task_arn: process.env.ECS_TASK_ARN,
  };
}
