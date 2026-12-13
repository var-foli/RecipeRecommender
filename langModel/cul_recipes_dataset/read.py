import json
 
with open("cul_recipes.json", "r") as f:
    recipes = json.load(f)
 
unique_names = set(recipe["Name"] for recipe in recipes)
unique_cuisines = set(recipe["Cuisine"] for recipe in recipes)
 
print(f"Unique recipe names:  {len(unique_names)}")
print(f"Unique cuisines:      {len(unique_cuisines)}")
