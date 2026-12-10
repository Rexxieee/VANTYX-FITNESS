from fastapi import APIRouter, Depends, HTTPException, status

from app.db import supabase
from app.dependencies import get_current_user
from app.models.schemas import ProfileResponse, ProfileUpsertRequest
from app.services.math_engine import calculate_macros

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=ProfileResponse)
def get_profile(user_id: str = Depends(get_current_user)) -> dict:
    """Return the authenticated user's profile row."""
    response = (
        supabase.table("profiles")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not initialized",
        )
    return response.data[0]


@router.put("", response_model=ProfileResponse)
def upsert_profile(
    payload: ProfileUpsertRequest,
    user_id: str = Depends(get_current_user),
) -> dict:
    """Validate stats, compute deterministic daily macro targets, and upsert the user profile."""
    macros = calculate_macros(
        weight_kg=payload.weight_kg,
        height_cm=payload.height_cm,
        age=payload.age,
        sex=payload.sex,
        activity_level=payload.activity_level,
        goal=payload.goal,
    )

    record = {
        "id": user_id,
        "full_name": payload.full_name,
        "weight_kg": payload.weight_kg,
        "height_cm": payload.height_cm,
        "age": payload.age,
        "sex": payload.sex,
        "activity_level": payload.activity_level,
        "goal": payload.goal,
        "gym_days_per_week": payload.gym_days_per_week,
        "target_kcal": macros["target_kcal"],
        "target_protein_g": macros["target_protein_g"],
        "target_carbs_g": macros["target_carbs_g"],
        "target_fat_g": macros["target_fat_g"],
    }

    response = (
        supabase.table("profiles")
        .upsert(record, on_conflict="id")
        .execute()
    )
    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save profile",
        )
    return response.data[0]
