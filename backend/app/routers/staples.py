from fastapi import APIRouter, Depends, HTTPException, status

from app.db import supabase
from app.dependencies import get_current_user
from app.models.schemas import StapleFoodCreateRequest, StapleFoodResponse

router = APIRouter(prefix="/api/staples", tags=["staples"])


@router.get("", response_model=list[StapleFoodResponse])
def list_staples(user_id: str = Depends(get_current_user)) -> list[dict]:
    """List built-in default staples and the authenticated user's custom staples."""
    response = (
        supabase.table("staple_foods")
        .select("*")
        .or_(f"user_id.is.null,user_id.eq.{user_id}")
        .order("is_favorite", desc=True)
        .order("name", desc=False)
        .execute()
    )
    return response.data or []


@router.post("", response_model=StapleFoodResponse, status_code=status.HTTP_201_CREATED)
def create_staple(
    payload: StapleFoodCreateRequest,
    user_id: str = Depends(get_current_user),
) -> dict:
    """Create a new custom staple food owned by the authenticated user."""
    record = {
        "user_id": user_id,
        "name": payload.name.strip(),
        "category": payload.category,
        "serving_label": payload.serving_label.strip(),
        "kcal": payload.kcal,
        "protein_g": payload.protein_g,
        "carbs_g": payload.carbs_g,
        "fat_g": payload.fat_g,
        "notes": payload.notes,
        "is_favorite": payload.is_favorite,
    }

    response = supabase.table("staple_foods").insert(record).execute()
    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create staple food",
        )
    return response.data[0]


@router.delete("/{staple_id}")
def delete_staple(
    staple_id: str,
    user_id: str = Depends(get_current_user),
) -> dict:
    """Delete a custom staple owned by the authenticated user (built-in staples are protected)."""
    lookup = (
        supabase.table("staple_foods")
        .select("id, user_id")
        .eq("id", staple_id)
        .limit(1)
        .execute()
    )
    if not lookup.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Staple food not found",
        )

    staple = lookup.data[0]
    if staple.get("user_id") is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Built-in staple foods cannot be deleted",
        )
    if str(staple["user_id"]) != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Staple food not found",
        )

    deleted = (
        supabase.table("staple_foods")
        .delete()
        .eq("id", staple_id)
        .eq("user_id", user_id)
        .execute()
    )
    if not deleted.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Staple food not found",
        )
    return {"deleted": True, "id": staple_id}
